import { t } from "./i18n.js?v=20261218";
import { nodeType } from "./config.js?v=20261218";

const ICON_BASE = "/static/icons/ui-sprite.svg?v=20261218";

export function icon(name, className = "") {
  return `<svg class="icon ${className}" aria-hidden="true"><use href="${ICON_BASE}#${name}"></use></svg>`;
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function nodeBadge(type, { size = "normal", className = "" } = {}) {
  const config = nodeType(type);
  return `<span class="node-badge color-${config.color} ${size === "small" ? "small" : ""} ${className}">
    <img src="/static/icons/nodes/${config.icon}.svg" alt="" draggable="false">
  </span>`;
}

export function nodeIconImage(type) {
  return `/static/icons/nodes/${nodeType(type).icon}.svg`;
}

export function initials(name) {
  const clean = String(name || "").trim();
  if (!clean) return "?";
  return clean.slice(0, 2).toUpperCase();
}

export function formatCount(key, count) {
  return t(key, { count: new Intl.NumberFormat(document.documentElement.lang || "en-US").format(count) });
}

export function debounce(fn, delay = 200) {
  let timeout = null;
  return (...args) => {
    window.clearTimeout(timeout);
    timeout = window.setTimeout(() => fn(...args), delay);
  };
}

export function uid() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const random = (Math.random() * 16) | 0;
    const value = char === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function showToast(message, { kind = "default", duration = 3200, detail = "" } = {}) {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const element = document.createElement("div");
  element.className = `toast toast-${kind}`;
  const glyph = kind === "error" ? "circle-alert" : kind === "success" ? "check" : "info";
  element.innerHTML =
    icon(glyph) +
    '<span class="toast-content"><span class="toast-message"></span><span class="toast-detail" dir="ltr" hidden></span></span>';
  element.querySelector(".toast-message").textContent = message;
  if (detail) {
    const detailNode = element.querySelector(".toast-detail");
    detailNode.hidden = false;
    detailNode.textContent = detail;
  }
  root.append(element);
  requestAnimationFrame(() => element.classList.add("visible"));
  window.setTimeout(() => {
    element.classList.remove("visible");
    window.setTimeout(() => element.remove(), 180);
  }, duration);
}

export function openModal({
  title,
  subtitle = "",
  body = "",
  actions = [],
  className = "",
  onMount,
  onClose,
  closeOnBackdrop = true
} = {}) {
  const root = document.getElementById("modal-root");
  if (!root) return { close() {} };
  const layer = document.createElement("div");
  layer.className = "modal-layer";
  layer.innerHTML = `
    <section class="modal ${className}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <header class="modal-head">
        <div>
          <h2 id="modal-title"></h2>
          <p class="modal-subtitle" hidden></p>
        </div>
        <button type="button" class="icon-button" data-close-modal aria-label="${escapeHtml(t("common.close"))}">
          ${icon("x")}
        </button>
      </header>
      <div class="modal-body"></div>
      <footer class="modal-actions"></footer>
    </section>`;
  layer.querySelector("h2").textContent = title || "";
  if (subtitle) {
    const subtitleNode = layer.querySelector(".modal-subtitle");
    subtitleNode.hidden = false;
    subtitleNode.textContent = subtitle;
  }
  const bodyRoot = layer.querySelector(".modal-body");
  if (body instanceof Node) bodyRoot.append(body);
  else bodyRoot.innerHTML = body;
  const actionsRoot = layer.querySelector(".modal-actions");
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    layer.classList.remove("visible");
    window.setTimeout(() => {
      layer.remove();
      document.body.classList.remove("modal-open");
    }, 150);
    if (typeof onClose === "function") onClose();
  };
  actions.forEach((action) => {
    if (!action) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = `button ${action.kind || "outline"} ${action.className || ""}`.trim();
    if (action.icon) button.innerHTML = icon(action.icon);
    const label = document.createElement("span");
    label.textContent = action.label;
    button.append(label);
    if (action.disabled) button.disabled = true;
    button.addEventListener("click", async () => {
      if (!action.onClick) {
        close();
        return;
      }
      if (button.dataset.busy === "1") return;
      button.dataset.busy = "1";
      button.disabled = true;
      try {
        await action.onClick({ close, button });
      } finally {
        button.dataset.busy = "0";
        if (button.isConnected) button.disabled = Boolean(action.disabled);
      }
    });
    actionsRoot.append(button);
  });
  layer.querySelectorAll("[data-close-modal]").forEach((button) => {
    button.addEventListener("click", close);
  });
  if (closeOnBackdrop) {
    layer.addEventListener("mousedown", (event) => {
      if (event.target === layer) close();
    });
  }
  const keyHandler = (event) => {
    if (event.key === "Escape") {
      close();
      document.removeEventListener("keydown", keyHandler);
    }
  };
  document.addEventListener("keydown", keyHandler);
  root.append(layer);
  document.body.classList.add("modal-open");
  requestAnimationFrame(() => {
    layer.classList.add("visible");
    const firstFocus = layer.querySelector("input, select, textarea, button:not([data-close-modal])");
    if (firstFocus) firstFocus.focus();
    if (typeof onMount === "function") onMount({ layer, close, bodyRoot, actionsRoot });
  });
  return { close, layer, bodyRoot, actionsRoot };
}

export function confirmDialog({
  title,
  message,
  confirmLabel = t("common.confirm"),
  cancelLabel = t("common.cancel"),
  danger = false
}) {
  return new Promise((resolve) => {
    let settled = false;
    const modal = openModal({
      title,
      body: `<p class="modal-copy"></p>`,
      actions: [
        {
          label: cancelLabel,
          kind: "outline",
          onClick: ({ close }) => {
            settled = true;
            close();
            resolve(false);
          }
        },
        {
          label: confirmLabel,
          kind: danger ? "danger" : "primary",
          onClick: ({ close }) => {
            settled = true;
            close();
            resolve(true);
          }
        }
      ],
      onMount: ({ layer }) => {
        layer.querySelector(".modal-copy").textContent = message;
        layer.addEventListener("DOMNodeRemoved", () => {
          if (!settled) {
            settled = true;
            resolve(false);
          }
        });
      }
    });
    const observer = new MutationObserver(() => {
      if (!document.body.contains(modal.layer) && !settled) {
        settled = true;
        resolve(false);
        observer.disconnect();
      }
    });
    observer.observe(document.getElementById("modal-root"), { childList: true });
  });
}

export function downloadJSON(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function readFileText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

export function readFileDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function slugify(value) {
  return String(value || "case")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .toLowerCase() || "case";
}

export function errorLabel(error) {
  if (!error) return t("common.error");
  if (error.code === "network") return t("common.error");
  const key = `error.${error.code}`;
  const message = t(key);
  return message === key ? t("common.error") : message;
}
