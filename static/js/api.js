export class ApiError extends Error {
  constructor(code, status, payload = null) {
    super(code);
    this.code = code;
    this.status = status;
    this.payload = payload;
  }
}

function csrfToken() {
  const form = document.getElementById("csrf-form");
  const input = form && form.querySelector('input[name="csrfmiddlewaretoken"]');
  if (input) return input.value;
  const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

let redirecting = false;

export async function apiRequest(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");
  if (method !== "GET" && method !== "HEAD") {
    headers.set("X-CSRFToken", csrfToken());
    if (options.body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
  }
  let response;
  try {
    response = await fetch(url, {
      credentials: "same-origin",
      ...options,
      method,
      headers
    });
  } catch (error) {
    throw new ApiError("network", 0);
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch (error) {}
  if (response.status === 401 && !url.endsWith("/login/")) {
    if (!redirecting) {
      redirecting = true;
      window.location.assign("/login/");
    }
    throw new ApiError("auth_required", 401, payload);
  }
  if (!response.ok) {
    throw new ApiError((payload && payload.error) || "unknown", response.status, payload);
  }
  return payload;
}

export const api = {
  session: () => apiRequest("/api/session/"),
  login: (username, password) =>
    apiRequest("/api/login/", { method: "POST", body: JSON.stringify({ username, password }) }),
  logout: () => apiRequest("/api/logout/", { method: "POST" }),
  changePassword: (currentPassword, newPassword) =>
    apiRequest("/api/change-password/", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword })
    }),
  listCases: () => apiRequest("/api/cases/"),
  createCase: (title, description = "") =>
    apiRequest("/api/cases/", { method: "POST", body: JSON.stringify({ title, description }) }),
  getCase: (id) => apiRequest(`/api/cases/${id}/`),
  saveCase: (id, payload) =>
    apiRequest(`/api/cases/${id}/`, { method: "PUT", body: JSON.stringify(payload) }),
  patchCase: (id, payload) =>
    apiRequest(`/api/cases/${id}/`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteCase: (id) => apiRequest(`/api/cases/${id}/`, { method: "DELETE" }),
  importCase: (payload) =>
    apiRequest("/api/cases/import/", { method: "POST", body: JSON.stringify(payload) }),
  exportCase: (id, payload) =>
    apiRequest(`/api/cases/${id}/export/`, { method: "POST", body: JSON.stringify({ payload }) }),
  listUsers: () => apiRequest("/api/users/"),
  createUser: (username, password, isAdmin) =>
    apiRequest("/api/users/", {
      method: "POST",
      body: JSON.stringify({ username, password, isAdmin })
    }),
  deleteUser: (id) => apiRequest(`/api/users/${id}/`, { method: "DELETE" }),
  resetUserPassword: (id, newPassword) =>
    apiRequest(`/api/users/${id}/reset-password/`, {
      method: "POST",
      body: JSON.stringify({ newPassword })
    })
};
