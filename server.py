#!/usr/bin/env python3
import argparse
import getpass
import os
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "octosint.settings")

VERSION = "1.0.0"
DEFAULT_PORT = 8787
COLORS = {
    "head": "\033[38;5;176m",
    "muted": "\033[38;5;245m",
    "cyan": "\033[38;5;81m",
    "green": "\033[38;5;114m",
    "red": "\033[38;5;203m",
    "yellow": "\033[38;5;222m",
    "bold": "\033[1m",
    "end": "\033[0m",
}
if not sys.stdout.isatty() or os.environ.get("NO_COLOR"):
    COLORS = {key: "" for key in COLORS}


def paint(key, text):
    return f"{COLORS[key]}{text}{COLORS['end']}"


def banner():
    print()
    print(f"{paint('head', 'OctoSINT')}  {paint('muted', 'OSINT investigation workspace')}")


def section(title):
    print()
    print(paint("head", title))
    print(paint("muted", "─" * 58))


def rule():
    print(paint("muted", "─" * 58))


def item(key, value):
    print(f"{paint('cyan', '>')} {key:<16}{value}")


def success(text):
    print(f"{paint('green', '✓')} {text}")


def warning(text):
    print(f"{paint('yellow', '!')} {text}")


def failure(text):
    print(f"{paint('red', 'x')} {text}", file=sys.stderr)


def styled_help():
    banner()
    section("Usage")
    print("  python server.py --start [--port PORT]")
    print("  python server.py --reset-password [USERNAME]")
    print("  python server.py --add-user [USERNAME] [--admin]")
    print("  python server.py --delete-user [USERNAME]")
    print("  python server.py --list-users")
    print("  python server.py --version")
    print()
    section("Flags")
    item("--start", "Start the local web app")
    item("--reset-password", "Set a new password for an account")
    item("--add-user", "Create a new account")
    item("--delete-user", "Delete an account")
    item("--list-users", "List local accounts")
    item("--admin", "Create the new account as an administrator")
    item("--port", f"Local port for --start (default {DEFAULT_PORT})")
    item("--version", "Print the OctoSINT version")
    item("--help", "Show this help")
    print()


class StyledParser(argparse.ArgumentParser):
    def error(self, message):
        banner()
        failure(message)
        print(paint("muted", "Run python server.py --help for usage."), file=sys.stderr)
        raise SystemExit(2)


def parse_args(argv):
    parser = StyledParser(add_help=False, prog="server.py")
    actions = parser.add_mutually_exclusive_group()
    actions.add_argument("--start", action="store_true")
    actions.add_argument("--reset-password", nargs="?", const="", metavar="USERNAME")
    actions.add_argument("--add-user", nargs="?", const="", metavar="USERNAME")
    actions.add_argument("--delete-user", nargs="?", const="", metavar="USERNAME")
    actions.add_argument("--list-users", action="store_true")
    actions.add_argument("--version", action="store_true")
    parser.add_argument("--admin", action="store_true")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--help", action="store_true")
    args = parser.parse_args(argv)
    if args.help or not argv:
        styled_help()
        raise SystemExit(0)
    if not any(
        [
            args.start,
            args.reset_password is not None,
            args.add_user is not None,
            args.delete_user is not None,
            args.list_users,
            args.version,
        ]
    ):
        styled_help()
        raise SystemExit(0)
    if args.admin and args.add_user is None:
        parser.error("--admin can only be used with --add-user")
    if args.port < 1 or args.port > 65535:
        parser.error("--port must be between 1 and 65535")
    return args


def django():
    try:
        import django as django_package
        from django.core.management import call_command
    except ImportError:
        failure("Django is not installed.")
        print(paint("muted", "Install dependencies with: pip install -r requirements.txt"), file=sys.stderr)
        raise SystemExit(1)
    try:
        django_package.setup()
        call_command("migrate", interactive=False, verbosity=0)
    except Exception as exc:
        failure(f"Could not initialize the database: {exc}")
        raise SystemExit(1)
    return django_package


def read_password(label):
    while True:
        password = getpass.getpass(f"{paint('cyan', '>')} {label}: ")
        if len(password) < 8:
            failure("Password must be at least 8 characters.")
            continue
        confirm = getpass.getpass(f"{paint('cyan', '>')} Confirm password: ")
        if password != confirm:
            failure("Passwords do not match.")
            continue
        return password


def read_username(prompt="Username"):
    value = input(f"{paint('cyan', '>')} {prompt}: ").strip()
    return value


def validate_username(username):
    from django.contrib.auth.models import User
    from django.contrib.auth.validators import UnicodeUsernameValidator
    from django.core.exceptions import ValidationError

    if not username:
        failure("Username is required.")
        return False
    try:
        UnicodeUsernameValidator()(username)
    except ValidationError:
        failure("Use letters, numbers, and @ . + - _ only.")
        return False
    if len(username) > 150:
        failure("Username is too long.")
        return False
    if User.objects.filter(username__iexact=username).exists():
        failure("That username already exists.")
        return False
    return True


def ensure_admin():
    from django.contrib.auth.models import User

    if User.objects.filter(is_staff=True).exists():
        return
    section("First run")
    print(paint("muted", "No administrator account found."))
    username = ""
    while not username:
        candidate = read_username("Admin username [admin]") or "admin"
        if validate_username(candidate):
            username = candidate
    password = read_password("Admin password")
    user = User.objects.create_superuser(username=username, password=password)
    success(f"Administrator created: {user.username}")


def list_users():
    from django.contrib.auth.models import User
    from django.db.models import Count

    section("Accounts")
    users = User.objects.annotate(case_count=Count("cases", distinct=True)).order_by("username")
    if not users:
        print(paint("muted", "No accounts yet."))
        return
    for user in users:
        role = "admin" if user.is_staff else "investigator"
        success(f"{user.username}  {paint('muted', role)}  {paint('muted', f'{user.case_count} case(s)')}")


def run_start(port):
    ensure_admin()
    from wsgiref.simple_server import WSGIRequestHandler, WSGIServer, make_server
    from socketserver import ThreadingMixIn
    from django.conf import settings
    from django.core.wsgi import get_wsgi_application

    class ThreadingServer(ThreadingMixIn, WSGIServer):
        daemon_threads = True
        allow_reuse_address = True

    class QuietHandler(WSGIRequestHandler):
        def log_message(self, format, *args):
            return

    try:
        httpd = make_server(
            "127.0.0.1",
            port,
            get_wsgi_application(),
            server_class=ThreadingServer,
            handler_class=QuietHandler,
        )
    except OSError as exc:
        failure(f"Could not bind 127.0.0.1:{port}: {exc}")
        raise SystemExit(1)

    section("Server")
    item("Web app", f"http://127.0.0.1:{port}")
    item("PID", os.getpid())
    item("Database", str(settings.DATABASES["default"]["NAME"]))
    item("Access", "localhost only")
    print()
    success("Ready. Press Ctrl+C to stop.")
    print()
    try:
        httpd.serve_forever(poll_interval=0.25)
    except KeyboardInterrupt:
        print()
        banner()
        success("Server stopped.")
    finally:
        httpd.server_close()


def run_reset_password(username):
    from django.contrib.auth.models import User

    if not username:
        username = read_username("Username")
    try:
        user = User.objects.get(username__iexact=username)
    except User.DoesNotExist:
        failure(f"Account not found: {username}")
        raise SystemExit(1)
    password = read_password(f"New password for {user.username}")
    user.set_password(password)
    user.save(update_fields=["password"])
    success(f"Password updated for {user.username}")


def run_add_user(username, admin):
    from django.contrib.auth.models import User

    while not username or not validate_username(username):
        if username:
            username = ""
        username = read_username("Username")
    password = read_password("Password")
    user = User.objects.create_user(username=username, password=password)
    if admin:
        user.is_staff = True
        user.save(update_fields=["is_staff"])
    role = "administrator" if admin else "investigator"
    success(f"Account created: {user.username} ({role})")


def run_delete_user(username):
    from django.contrib.auth.models import User

    if not username:
        username = read_username("Username")
    try:
        user = User.objects.select_related().get(username__iexact=username)
    except User.DoesNotExist:
        failure(f"Account not found: {username}")
        raise SystemExit(1)
    other_admins = User.objects.filter(is_staff=True).exclude(id=user.id).count()
    if user.is_staff and other_admins == 0:
        failure("Cannot delete the last administrator.")
        raise SystemExit(1)
    answer = input(
        f"{paint('yellow', '!')} Delete {user.username} and transfer their cases to the remaining admin? [y/N]: "
    ).strip().lower()
    if answer not in {"y", "yes"}:
        print(paint("muted", "Cancelled."))
        return
    replacement = User.objects.filter(is_staff=True).exclude(id=user.id).order_by("id").first()
    if replacement is None:
        failure("No administrator available to receive the cases.")
        raise SystemExit(1)
    user.cases.update(owner=replacement)
    user.delete()
    success(f"Account deleted: {username}")


def main(argv=None):
    args = parse_args(sys.argv[1:] if argv is None else argv)
    banner()
    if args.version:
        print(f"  version {VERSION}")
        return
    django()
    if args.start:
        run_start(args.port)
    elif args.reset_password is not None:
        run_reset_password(args.reset_password)
    elif args.add_user is not None:
        run_add_user(args.add_user, args.admin)
    elif args.delete_user is not None:
        run_delete_user(args.delete_user)
    elif args.list_users:
        list_users()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print()
        failure("Interrupted.")
        raise SystemExit(130)
