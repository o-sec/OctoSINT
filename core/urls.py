from django.urls import path

from . import api, views

urlpatterns = [
    path("", views.home, name="home"),
    path("login/", views.login_page, name="login"),
    path("app/", views.app_page, name="app"),
    path("incognito/", views.incognito_page, name="incognito"),
    path("favicon.ico", views.favicon, name="favicon"),
    path("api/session/", api.session_view, name="api-session"),
    path("api/login/", api.login_view, name="api-login"),
    path("api/logout/", api.logout_view, name="api-logout"),
    path("api/change-password/", api.change_password_view, name="api-change-password"),
    path("api/cases/", api.cases_view, name="api-cases"),
    path("api/cases/import/", api.import_case_view, name="api-import-case"),
    path("api/cases/<uuid:case_id>/export/", api.export_case_view, name="api-case-export"),
    path("api/cases/<uuid:case_id>/", api.case_view, name="api-case"),
    path("api/users/", api.users_view, name="api-users"),
    path("api/users/<int:user_id>/", api.user_view, name="api-user"),
    path("api/users/<int:user_id>/reset-password/", api.reset_user_password_view, name="api-user-reset"),
]
