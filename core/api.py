import json
import math
import uuid
from functools import wraps
from pathlib import Path

from django.conf import settings
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.validators import UnicodeUsernameValidator
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Count
from django.http import JsonResponse
from django.utils import timezone
from django.utils.text import slugify
from django.views.decorators.http import require_http_methods

from .models import Case, Edge, Node

MAX_NODES = 5000
MAX_EDGES = 20000
MAX_EXPORT_BYTES = 50 * 1024 * 1024
USERNAME_VALIDATOR = UnicodeUsernameValidator()


class ApiError(Exception):
    def __init__(self, code, status=400):
        super().__init__(code)
        self.code = code
        self.status = status


def api_endpoint(methods):
    def decorator(view):
        @wraps(view)
        def wrapped(request, *args, **kwargs):
            if request.method not in methods:
                return JsonResponse({"error": "method_not_allowed"}, status=405)
            try:
                return view(request, *args, **kwargs)
            except ApiError as exc:
                return JsonResponse({"error": exc.code}, status=exc.status)

        return wrapped

    return decorator


def auth_required(view):
    @wraps(view)
    def wrapped(request, *args, **kwargs):
        if not request.user.is_authenticated:
            return JsonResponse({"error": "auth_required"}, status=401)
        return view(request, *args, **kwargs)

    return wrapped


def admin_required(view):
    @wraps(view)
    def wrapped(request, *args, **kwargs):
        if not request.user.is_authenticated:
            return JsonResponse({"error": "auth_required"}, status=401)
        if not request.user.is_staff:
            return JsonResponse({"error": "forbidden"}, status=403)
        return view(request, *args, **kwargs)

    return wrapped


def _body(request):
    if request.content_type != "application/json":
        raise ApiError("invalid_content_type", 415)
    try:
        data = json.loads(request.body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        raise ApiError("invalid_json")
    if not isinstance(data, dict):
        raise ApiError("invalid_json")
    return data


def _clean_text(value, field, max_length, required=False):
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise ApiError(f"invalid_{field}")
    value = value.strip()
    if required and not value:
        raise ApiError(f"{field}_required")
    if len(value) > max_length:
        raise ApiError(f"{field}_too_long")
    return value


def _string_list(value, field, max_items=200, max_length=4096):
    if value is None:
        return []
    if not isinstance(value, list):
        raise ApiError(f"invalid_{field}")
    if len(value) > max_items:
        raise ApiError(f"too_many_{field}")
    result = []
    for item in value:
        if not isinstance(item, str):
            raise ApiError(f"invalid_{field}")
        item = item.strip()
        if len(item) > max_length:
            raise ApiError(f"invalid_{field}")
        if item:
            result.append(item)
    return result


def _uuid_string(value, field):
    try:
        return str(uuid.UUID(str(value)))
    except (ValueError, TypeError, AttributeError):
        raise ApiError(f"invalid_{field}")


def _finite_number(value, field):
    if isinstance(value, bool):
        raise ApiError(f"invalid_{field}")
    try:
        number = float(value)
    except (ValueError, TypeError):
        raise ApiError(f"invalid_{field}")
    if not math.isfinite(number) or abs(number) > 1_000_000_000:
        raise ApiError(f"invalid_{field}")
    return number


def _normalize_nodes(raw_nodes, remap=False):
    if not isinstance(raw_nodes, list):
        raise ApiError("invalid_nodes")
    if len(raw_nodes) > MAX_NODES:
        raise ApiError("too_many_nodes")
    ids = set()
    id_map = {}
    nodes = []
    for raw in raw_nodes:
        if not isinstance(raw, dict):
            raise ApiError("invalid_node")
        old_id = str(raw.get("id", "")).strip()
        if not old_id:
            raise ApiError("invalid_node_id")
        try:
            node_id = str(uuid.uuid4()) if remap else _uuid_string(old_id, "node_id")
        except ApiError:
            if not remap:
                raise
            node_id = str(uuid.uuid4())
        if old_id in id_map:
            raise ApiError("duplicate_node_id")
        id_map[old_id] = node_id
        if node_id in ids:
            raise ApiError("duplicate_node_id")
        ids.add(node_id)
        node_type = _clean_text(raw.get("type"), "node_type", 40, required=True)
        label = _clean_text(raw.get("label"), "node_label", 300, required=True)
        x = _finite_number(raw.get("x", 0), "node_position")
        y = _finite_number(raw.get("y", 0), "node_position")
        properties = raw.get("properties") or {}
        if not isinstance(properties, dict):
            raise ApiError("invalid_node_properties")
        notes = _clean_text(raw.get("notes"), "node_notes", 100_000)
        tags = _string_list(raw.get("tags"), "tags", 200, 80)
        sources = _string_list(raw.get("sources"), "sources", 200, 4096)
        try:
            properties = json.loads(json.dumps(properties))
        except (TypeError, ValueError):
            raise ApiError("invalid_node_properties")
        nodes.append(
            {
                "id": node_id,
                "type": node_type,
                "label": label,
                "x": x,
                "y": y,
                "properties": properties,
                "notes": notes,
                "tags": tags,
                "sources": sources,
            }
        )
    return nodes, id_map


def _normalize_edges(raw_edges, id_map, remap=False):
    if not isinstance(raw_edges, list):
        raise ApiError("invalid_edges")
    if len(raw_edges) > MAX_EDGES:
        raise ApiError("too_many_edges")
    edges = []
    seen = set()
    for raw in raw_edges:
        if not isinstance(raw, dict):
            raise ApiError("invalid_edge")
        old_id = str(raw.get("id", "")).strip()
        if not old_id:
            raise ApiError("invalid_edge_id")
        try:
            edge_id = str(uuid.uuid4()) if remap else _uuid_string(old_id, "edge_id")
        except ApiError:
            if not remap:
                raise
            edge_id = str(uuid.uuid4())
        if edge_id in seen:
            raise ApiError("duplicate_edge_id")
        seen.add(edge_id)
        source = str(raw.get("source", ""))
        target = str(raw.get("target", ""))
        if source not in id_map or target not in id_map:
            raise ApiError("invalid_edge_reference")
        label = _clean_text(raw.get("label") or "related to", "edge_label", 120, required=True)
        notes = _clean_text(raw.get("notes"), "edge_notes", 100_000)
        edges.append(
            {
                "id": edge_id,
                "source": id_map[source],
                "target": id_map[target],
                "label": label,
                "notes": notes,
            }
        )
    return edges


def _serialize_node(node):
    return {
        "id": str(node.id),
        "type": node.type,
        "label": node.label,
        "x": node.x,
        "y": node.y,
        "properties": node.properties,
        "notes": node.notes,
        "tags": node.tags,
        "sources": node.sources,
    }


def _serialize_edge(edge):
    return {
        "id": str(edge.id),
        "source": str(edge.source_id),
        "target": str(edge.target_id),
        "label": edge.label,
        "notes": edge.notes,
    }


def _serialize_case(case, full=False):
    data = {
        "id": str(case.id),
        "title": case.title,
        "description": case.description,
        "owner": case.owner.username,
        "ownerId": case.owner_id,
        "revision": case.revision,
        "createdAt": case.created_at.isoformat(),
        "updatedAt": case.updated_at.isoformat(),
    }
    if full:
        data["nodes"] = [_serialize_node(node) for node in case.nodes.all()]
        data["edges"] = [_serialize_edge(edge) for edge in case.edges.all()]
    return data


def _serialize_case_summary(case):
    data = _serialize_case(case)
    data["nodeCount"] = getattr(case, "node_count", 0)
    data["edgeCount"] = getattr(case, "edge_count", 0)
    return data


def _serialize_user(user):
    return {
        "id": user.id,
        "username": user.username,
        "isAdmin": bool(user.is_staff),
        "dateJoined": user.date_joined.isoformat(),
        "lastLogin": user.last_login.isoformat() if user.last_login else None,
    }


def _get_case(request, case_id):
    try:
        case = Case.objects.select_related("owner").get(id=case_id)
    except (Case.DoesNotExist, ValidationError):
        raise ApiError("case_not_found", 404)
    if not request.user.is_staff and case.owner_id != request.user.id:
        raise ApiError("case_not_found", 404)
    return case


@require_http_methods(["GET"])
@auth_required
def session_view(request):
    return JsonResponse({"user": _serialize_user(request.user)})


@api_endpoint(["POST"])
def login_view(request):
    data = _body(request)
    username = _clean_text(data.get("username"), "username", 150)
    password = data.get("password")
    if not isinstance(password, str):
        password = ""
    ip = request.META.get("REMOTE_ADDR", "local")
    throttle_key = f"login-throttle:{ip}:{username.lower()}"
    failures = cache.get(throttle_key, 0)
    if failures >= 5:
        return JsonResponse({"error": "too_many_attempts"}, status=429)
    user = authenticate(request, username=username, password=password)
    if user is None:
        cache.set(throttle_key, failures + 1, timeout=300)
        return JsonResponse({"error": "invalid_credentials"}, status=401)
    if not user.is_active:
        return JsonResponse({"error": "account_disabled"}, status=403)
    cache.delete(throttle_key)
    login(request, user)
    return JsonResponse({"user": _serialize_user(user)})


@api_endpoint(["POST"])
@auth_required
def logout_view(request):
    logout(request)
    return JsonResponse({"ok": True})


@api_endpoint(["POST"])
@auth_required
def change_password_view(request):
    data = _body(request)
    current = data.get("currentPassword")
    new_password = data.get("newPassword")
    if not isinstance(current, str) or not request.user.check_password(current):
        raise ApiError("invalid_current_password")
    if not isinstance(new_password, str) or len(new_password) < 8:
        raise ApiError("password_too_short")
    try:
        validate_password(new_password, user=request.user)
    except ValidationError:
        raise ApiError("weak_password")
    request.user.set_password(new_password)
    request.user.save(update_fields=["password"])
    update_session_auth_hash(request, request.user)
    return JsonResponse({"ok": True})


@api_endpoint(["GET", "POST"])
@auth_required
def cases_view(request):
    if request.method == "GET":
        queryset = Case.objects.select_related("owner")
        if not request.user.is_staff:
            queryset = queryset.filter(owner=request.user)
        queryset = queryset.annotate(
            node_count=Count("nodes", distinct=True),
            edge_count=Count("edges", distinct=True),
        )
        return JsonResponse({"cases": [_serialize_case_summary(case) for case in queryset]})

    data = _body(request)
    title = _clean_text(data.get("title"), "title", 200, required=True)
    description = _clean_text(data.get("description"), "description", 5000)
    case = Case.objects.create(owner=request.user, title=title, description=description)
    return JsonResponse({"case": _serialize_case(case, full=True)}, status=201)


def _validate_graph_payload(data):
    title = _clean_text(data.get("title"), "title", 200, required=True)
    description = _clean_text(data.get("description"), "description", 5000)
    revision = data.get("revision")
    if isinstance(revision, bool) or not isinstance(revision, int):
        raise ApiError("invalid_revision")
    nodes, id_map = _normalize_nodes(data.get("nodes"))
    edges = _normalize_edges(data.get("edges"), id_map)
    return title, description, revision, nodes, edges


@api_endpoint(["GET", "PUT", "PATCH", "DELETE"])
@auth_required
def case_view(request, case_id):
    case = _get_case(request, case_id)
    if request.method == "GET":
        return JsonResponse({"case": _serialize_case(case, full=True)})

    if request.method == "DELETE":
        case.delete()
        return JsonResponse({"ok": True})

    data = _body(request)
    if request.method == "PATCH":
        if "title" in data:
            case.title = _clean_text(data.get("title"), "title", 200, required=True)
        if "description" in data:
            case.description = _clean_text(data.get("description"), "description", 5000)
        case.save()
        return JsonResponse({"case": _serialize_case(case)})

    title, description, revision, nodes, edges = _validate_graph_payload(data)
    with transaction.atomic():
        locked = Case.objects.select_for_update().get(id=case.id)
        if locked.revision != revision:
            raise ApiError("revision_conflict", 409)
        locked.title = title
        locked.description = description
        locked.revision += 1
        locked.save()
        locked.nodes.all().delete()
        Node.objects.bulk_create(
            [
                Node(
                    id=item["id"],
                    case=locked,
                    type=item["type"],
                    label=item["label"],
                    x=item["x"],
                    y=item["y"],
                    properties=item["properties"],
                    notes=item["notes"],
                    tags=item["tags"],
                    sources=item["sources"],
                )
                for item in nodes
            ],
            batch_size=500,
        )
        Edge.objects.bulk_create(
            [
                Edge(
                    id=item["id"],
                    case=locked,
                    source_id=item["source"],
                    target_id=item["target"],
                    label=item["label"],
                    notes=item["notes"],
                )
                for item in edges
            ],
            batch_size=500,
        )
    return JsonResponse(
        {
            "revision": locked.revision,
            "savedAt": timezone.now().isoformat(),
            "nodeCount": len(nodes),
            "edgeCount": len(edges),
        }
    )


@api_endpoint(["POST"])
@auth_required
def import_case_view(request):
    data = _body(request)
    payload_case = data.get("case")
    if not isinstance(payload_case, dict):
        payload_case = {}
    title = _clean_text(payload_case.get("title"), "title", 200) or "Imported case"
    description = _clean_text(payload_case.get("description"), "description", 5000)
    nodes, id_map = _normalize_nodes(data.get("nodes"), remap=True)
    edges = _normalize_edges(data.get("edges"), id_map, remap=True)
    with transaction.atomic():
        case = Case.objects.create(owner=request.user, title=title, description=description, revision=1)
        Node.objects.bulk_create(
            [
                Node(
                    id=item["id"],
                    case=case,
                    type=item["type"],
                    label=item["label"],
                    x=item["x"],
                    y=item["y"],
                    properties=item["properties"],
                    notes=item["notes"],
                    tags=item["tags"],
                    sources=item["sources"],
                )
                for item in nodes
            ],
            batch_size=500,
        )
        Edge.objects.bulk_create(
            [
                Edge(
                    id=item["id"],
                    case=case,
                    source_id=item["source"],
                    target_id=item["target"],
                    label=item["label"],
                    notes=item["notes"],
                )
                for item in edges
            ],
            batch_size=500,
        )
    return JsonResponse({"case": _serialize_case(case, full=True)}, status=201)


@api_endpoint(["POST"])
@auth_required
def export_case_view(request, case_id):
    case = _get_case(request, case_id)
    data = _body(request)
    payload = data.get("payload")
    if not isinstance(payload, dict) or payload.get("format") != "octosint.case":
        raise ApiError("invalid_export")
    nodes = payload.get("nodes")
    edges = payload.get("edges")
    if not isinstance(nodes, list) or not isinstance(edges, list):
        raise ApiError("invalid_export")
    if len(nodes) > MAX_NODES or len(edges) > MAX_EDGES:
        raise ApiError("export_too_large")
    payload_case = payload.get("case")
    if not isinstance(payload_case, dict):
        payload_case = {}
    title = _clean_text(payload_case.get("title"), "title", 200) or case.title
    try:
        serialized = json.dumps(payload, ensure_ascii=False, indent=2)
    except (TypeError, ValueError):
        raise ApiError("invalid_export")
    encoded = serialized.encode("utf-8")
    if len(encoded) > MAX_EXPORT_BYTES:
        raise ApiError("export_too_large")

    export_dir = Path(settings.DATA_DIR) / "exports"
    export_dir.mkdir(parents=True, exist_ok=True)
    stem = slugify(title, allow_unicode=True) or "octosint-case"
    stamp = timezone.now().strftime("%Y%m%d-%H%M%S")
    path = export_dir / f"{stem}-{stamp}.json"
    if path.exists():
        path = export_dir / f"{stem}-{stamp}-{uuid.uuid4().hex[:6]}.json"
    try:
        path.write_bytes(encoded + b"\n")
    except OSError:
        raise ApiError("export_failed", 500)
    return JsonResponse({"path": str(path.resolve()), "filename": path.name, "bytes": len(encoded)})


@api_endpoint(["GET", "POST"])
@admin_required
def users_view(request):
    if request.method == "GET":
        users = User.objects.annotate(case_count=Count("cases", distinct=True)).order_by("username")
        return JsonResponse(
            {
                "users": [
                    {
                        **_serialize_user(user),
                        "caseCount": getattr(user, "case_count", 0),
                    }
                    for user in users
                ]
            }
        )

    data = _body(request)
    username = _clean_text(data.get("username"), "username", 150, required=True)
    password = data.get("password")
    is_admin = bool(data.get("isAdmin"))
    if not isinstance(password, str):
        raise ApiError("password_required")
    if len(password) < 8:
        raise ApiError("password_too_short")
    try:
        USERNAME_VALIDATOR(username)
    except ValidationError:
        raise ApiError("invalid_username")
    if User.objects.filter(username__iexact=username).exists():
        raise ApiError("username_taken")
    user = User.objects.create_user(username=username, password=password)
    user.is_staff = is_admin
    user.save(update_fields=["is_staff"])
    return JsonResponse({"user": _serialize_user(user)}, status=201)


@api_endpoint(["DELETE"])
@admin_required
def user_view(request, user_id):
    if user_id == request.user.id:
        raise ApiError("cannot_delete_self")
    try:
        target = User.objects.get(id=user_id)
    except User.DoesNotExist:
        raise ApiError("user_not_found", 404)
    with transaction.atomic():
        target.cases.update(owner=request.user)
        target.delete()
    return JsonResponse({"ok": True})


@api_endpoint(["POST"])
@admin_required
def reset_user_password_view(request, user_id):
    if user_id == request.user.id:
        raise ApiError("cannot_reset_self")
    try:
        target = User.objects.get(id=user_id)
    except User.DoesNotExist:
        raise ApiError("user_not_found", 404)
    data = _body(request)
    new_password = data.get("newPassword")
    if not isinstance(new_password, str) or len(new_password) < 8:
        raise ApiError("password_too_short")
    try:
        validate_password(new_password, user=target)
    except ValidationError:
        raise ApiError("weak_password")
    target.set_password(new_password)
    target.save(update_fields=["password"])
    return JsonResponse({"ok": True})
