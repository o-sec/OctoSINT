from django.conf import settings
from django.urls import include, path, re_path
from django.views.static import serve


def static_file(request, path):
    response = serve(request, path, document_root=settings.STATICFILES_DIRS[0])
    response["Cache-Control"] = "no-store"
    return response


urlpatterns = [
    re_path(r"^static/(?P<path>.*)$", static_file),
    path("", include("core.urls")),
]
