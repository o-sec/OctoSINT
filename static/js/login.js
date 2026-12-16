import { api, ApiError } from "./api.js?v=20261218";
import { applyTranslations, getLanguage, setLanguage, t } from "./i18n.js?v=20261218";
import { toggleTheme } from "./theme.js?v=20261218";

const html = document.documentElement;
const form = document.getElementById("login-form");
const usernameInput = document.getElementById("login-username");
const passwordInput = document.getElementById("login-password");
const errorNode = document.getElementById("login-error");
const submitButton = document.getElementById("login-button");
const passwordToggle = document.getElementById("password-toggle");
const forgotDialog = document.getElementById("forgot-dialog");

function updateChrome() {
  document.title = `OctoSINT — ${t("login.title")}`;
  document.getElementById("theme-toggle")?.setAttribute("aria-label", t("nav.theme"));
  document.getElementById("lang-toggle")?.setAttribute("aria-label", t("nav.language"));
  passwordToggle?.setAttribute(
    "aria-label",
    passwordInput.type === "password" ? t("login.showPassword") : t("login.hidePassword")
  );
}

function applyLocalTranslations() {
  applyTranslations();
  updateChrome();
}

function setError(message) {
  errorNode.hidden = !message;
  errorNode.textContent = message || "";
  usernameInput.classList.toggle("has-error", Boolean(message));
  passwordInput.classList.toggle("has-error", Boolean(message));
  if (message) {
    submitButton.classList.remove("is-loading");
    submitButton.disabled = false;
  }
}

function clearError() {
  if (!errorNode.hidden) setError("");
}

function setLoading(loading) {
  submitButton.disabled = loading;
  submitButton.classList.toggle("is-loading", loading);
  submitButton.querySelector(".button-label").textContent = loading ? t("login.signingIn") : t("login.submit");
}

applyLocalTranslations();

document.getElementById("theme-toggle")?.addEventListener("click", () => {
  toggleTheme();
});

document.getElementById("lang-toggle")?.addEventListener("click", () => {
  setLanguage(getLanguage() === "ar-SA" ? "en-US" : "ar-SA");
  applyLocalTranslations();
});

passwordToggle?.addEventListener("click", () => {
  const showing = passwordInput.type === "text";
  passwordInput.type = showing ? "password" : "text";
  passwordToggle.classList.toggle("is-showing", !showing);
  passwordToggle.setAttribute("aria-label", showing ? t("login.showPassword") : t("login.hidePassword"));
});

usernameInput.addEventListener("input", clearError);
passwordInput.addEventListener("input", clearError);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  const username = usernameInput.value.trim();
  const password = passwordInput.value;
  if (!username || !password) {
    setError(t("login.required"));
    return;
  }
  setLoading(true);
  try {
    await api.login(username, password);
    window.location.assign("/app/");
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === "invalid_credentials") setError(t("login.invalid"));
      else if (error.code === "too_many_attempts") setError(t("login.throttle"));
      else if (error.code === "account_disabled") setError(t("login.disabled"));
      else setError(t("common.error"));
    } else {
      setError(t("common.error"));
    }
    setLoading(false);
  }
});

document.getElementById("incognito-button")?.addEventListener("click", () => {
  window.location.assign("/incognito/");
});

document.getElementById("forgot-link")?.addEventListener("click", () => {
  if (typeof forgotDialog.showModal === "function") forgotDialog.showModal();
});

forgotDialog?.querySelectorAll("[data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => forgotDialog.close());
});

forgotDialog?.addEventListener("click", (event) => {
  if (event.target === forgotDialog) forgotDialog.close();
});

window.addEventListener("octolangchange", applyLocalTranslations);
