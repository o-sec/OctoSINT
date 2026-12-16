from django.contrib.auth.decorators import login_required
from django.http import HttpResponse, JsonResponse
from django.shortcuts import redirect, render
from django.views.decorators.csrf import ensure_csrf_cookie


def home(request):
    if request.user.is_authenticated:
        return redirect("app")
    return redirect("login")


@ensure_csrf_cookie
def login_page(request):
    if request.user.is_authenticated:
        return redirect("app")
    return render(request, "login.html")


@login_required
@ensure_csrf_cookie
def app_page(request):
    return render(request, "app.html", {"incognito": False})


def incognito_page(request):
    return render(request, "app.html", {"incognito": True})


def favicon(request):
    return redirect("/static/icons/favicon.ico")


def csrf_failure(request, reason=""):
    if request.path.startswith("/api/"):
        return JsonResponse({"error": "csrf_failed"}, status=403)
    return HttpResponse("Forbidden", status=403, content_type="text/plain")
