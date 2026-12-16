import { api } from "./api.js?v=20261218";
import { applyTheme, configureTheme, getTheme, toggleTheme } from "./theme.js?v=20261218";
import {
  applyTranslations,
  formatDate,
  getLanguage,
  relativeTime,
  setLanguage,
  t
} from "./i18n.js?v=20261218";
import { renderGraphScreen, renderPalette } from "./graph-renderers.js?v=20261218";
import { GraphWorkspace } from "./graph.js?v=20261218";
import { getShortcuts, resetShortcuts, updateShortcut } from "./shortcuts.js?v=20261218";
import {
  confirmDialog,
  downloadJSON,
  errorLabel,
  escapeHtml,
  icon,
  initials,
  openModal,
  readFileText,
  showToast,
  slugify
} from "./ui.js?v=20261218";

const VERSION = "1.0.0";
const shell = document.getElementById("app-shell");
const screen = document.getElementById("screen");
const contextPanel = document.getElementById("context-panel");
const contextEyebrow = document.getElementById("context-eyebrow");
const contextTitle = document.getElementById("context-title");
const contextBody = document.getElementById("context-body");
const contextFooter = document.getElementById("context-footer");

const incognito = shell.dataset.incognito === "true";
const isAdmin = shell.dataset.admin === "true" && !incognito;
let user = incognito
  ? { username: "", isAdmin: false, dateJoined: null, lastLogin: null }
  : null;
let workspace = null;
let currentCase = null;
let currentScreen = "cases";
let graphStats = { nodes: 0, edges: 0 };
let casesCache = [];

configureTheme({ noPersist: incognito });

function panelIsOpen() {
  return !shell.classList.contains("panel-collapsed");
}

function setPanelOpen(open) {
  shell.classList.toggle("panel-collapsed", !open);
  const toggle = document.getElementById("panel-toggle");
  if (!toggle) return;
  const key = open ? "nav.closePanel" : "nav.openPanel";
  toggle.innerHTML = icon(open ? "panel-left-close" : "panel-left-open", "directional");
  toggle.dataset.tooltipKey = key;
  toggle.dataset.tooltip = t(key);
  toggle.dataset.i18nAria = key;
  toggle.setAttribute("aria-label", t(key));
  toggle.title = t(key);
}

function togglePanel() {
  setPanelOpen(!panelIsOpen());
}

function setActiveNav(key) {
  shell.querySelectorAll("[data-nav]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.nav === key);
  });
}

function setPanel({ eyebrow, title, body = "", footer = "" }) {
  contextEyebrow.textContent = eyebrow || "";
  contextTitle.textContent = title || "";
  if (body instanceof Node) {
    contextBody.replaceChildren(body);
  } else {
    contextBody.innerHTML = body;
  }
  if (footer instanceof Node) {
    contextFooter.replaceChildren(footer);
  } else {
    contextFooter.innerHTML = footer;
  }
  applyTranslations(contextBody);
  applyTranslations(contextFooter);
}

function userFooter() {
  if (incognito) {
    return `<div class="panel-user">
      <span class="avatar incognito-avatar">${icon("shield")}</span>
      <div class="panel-user-text">
        <strong>${escapeHtml(t("common.incognito"))}</strong>
        <span>${escapeHtml(t("graph.incognitoBanner"))}</span>
      </div>
    </div>`;
  }
  return `<div class="panel-user">
    <span class="avatar">${escapeHtml(initials(user?.username))}</span>
    <div class="panel-user-text">
      <strong>${escapeHtml(user?.username || "")}</strong>
      <span>${escapeHtml(user?.isAdmin ? t("common.admin") : t("common.investigator"))}</span>
    </div>
  </div>`;
}

function setCasesPanel() {
  setPanel({
    eyebrow: t("cases.eyebrow"),
    title: t("cases.quickActions"),
    body: `<div class="panel-menu">
      <button type="button" class="panel-menu-item" data-app-action="new-case">
        ${icon("plus")}<span>${escapeHtml(t("cases.new"))}</span>
      </button>
      <button type="button" class="panel-menu-item" data-app-action="import-case">
        ${icon("download")}<span>${escapeHtml(t("cases.import"))}</span>
      </button>
    </div>
    <p class="panel-note">${escapeHtml(t("cases.subtitle"))}</p>`,
    footer: userFooter()
  });
}

function setGraphPanel() {
  setPanel({
    eyebrow: t("graph.paletteEyebrow"),
    title: t("graph.nodeLibrary"),
    body: renderPalette(),
    footer: graphFooter()
  });
}

function graphFooter() {
  const incognitoAction = incognito
    ? `<button type="button" class="button outline small panel-exit" data-app-action="exit-incognito">
         ${icon("log-out", "directional")}<span>${escapeHtml(t("graph.exitIncognito"))}</span>
       </button>`
    : "";
  return `<div class="panel-stats">
    <div class="panel-stat"><strong>${graphStats.nodes}</strong><span>${escapeHtml(t("graph.nodesLabel"))}</span></div>
    <div class="panel-stat"><strong>${graphStats.edges}</strong><span>${escapeHtml(t("graph.edgesLabel"))}</span></div>
  </div>
  <p class="panel-hint">${escapeHtml(incognito ? t("graph.incognitoNote") : t("inspector.unsavedNote"))}</p>
  ${incognitoAction}`;
}

function updateGraphFooter(stats = graphStats) {
  graphStats = stats;
  if (currentScreen !== "graph") return;
  contextFooter.innerHTML = graphFooter();
}

function caseExportPayload(caseData) {
  return {
    format: "octosint.case",
    version: 1,
    exportedAt: new Date().toISOString(),
    case: {
      id: caseData.id,
      title: caseData.title,
      description: caseData.description || ""
    },
    nodes: caseData.nodes || [],
    edges: caseData.edges || []
  };
}

function caseTime(caseInfo) {
  return relativeTime(caseInfo.updatedAt || caseInfo.createdAt);
}

function countText(count, singularKey, pluralKey) {
  return t(count === 1 ? singularKey : pluralKey, { count });
}

function caseCard(caseInfo) {
  const description = caseInfo.description
    ? `<p class="case-description">${escapeHtml(caseInfo.description)}</p>`
    : "";
  return `<article class="case-card" data-case-id="${caseInfo.id}">
    <button type="button" class="case-open-button" data-app-action="open-case" data-case-id="${caseInfo.id}">
      <span class="case-icon">${icon("network")}</span>
      <span class="case-card-content">
        <span class="case-card-title-row">
          <strong>${escapeHtml(caseInfo.title)}</strong>
          ${isAdmin && caseInfo.ownerId !== user?.id ? `<span class="badge">${escapeHtml(caseInfo.owner || "")}</span>` : ""}
        </span>
        ${description}
        <span class="case-meta">
          <span>${escapeHtml(countText(caseInfo.nodeCount, "common.node", "common.nodes"))}</span>
          <span>${escapeHtml(countText(caseInfo.edgeCount, "common.edge", "common.edges"))}</span>
          <span>${escapeHtml(t("cases.updated", { time: caseTime(caseInfo) }))}</span>
        </span>
      </span>
    </button>
    <div class="case-actions">
      <button type="button" class="icon-button small" data-app-action="export-case" data-case-id="${caseInfo.id}"
              data-tooltip="cases.export" data-i18n-aria="cases.export" aria-label="Export">${icon("upload")}</button>
      <button type="button" class="icon-button small" data-app-action="rename-case" data-case-id="${caseInfo.id}"
              data-tooltip="cases.rename" data-i18n-aria="cases.rename" aria-label="Rename">${icon("pencil")}</button>
      <button type="button" class="icon-button small danger-text" data-app-action="delete-case" data-case-id="${caseInfo.id}"
              data-tooltip="cases.delete" data-i18n-aria="cases.delete" aria-label="Delete">${icon("trash-2")}</button>
    </div>
  </article>`;
}

function renderCasesScreen() {
  currentScreen = "cases";
  setActiveNav("cases");
  screen.innerHTML = `<div class="page-scroll">
    <div class="page">
      <header class="page-head">
        <div>
          <p class="eyebrow">${escapeHtml(t("cases.eyebrow"))}</p>
          <h1>${escapeHtml(t("cases.title"))}</h1>
          <p class="page-subtitle">${escapeHtml(t("cases.subtitle"))}</p>
        </div>
        <div class="page-actions">
          <button type="button" class="button outline" data-app-action="import-case">
            ${icon("download")}<span>${escapeHtml(t("cases.import"))}</span>
          </button>
          <button type="button" class="button primary" data-app-action="new-case">
            ${icon("plus")}<span>${escapeHtml(t("cases.new"))}</span>
          </button>
        </div>
      </header>
      <section class="content-section">
        <div class="section-head">
          <h2>${escapeHtml(t("cases.saved"))}</h2>
          <span class="section-count" id="cases-count"></span>
        </div>
        <div class="cases-grid" id="cases-grid">
          <div class="case-skeleton"></div>
          <div class="case-skeleton"></div>
          <div class="case-skeleton"></div>
        </div>
      </section>
    </div>
  </div>`;
  setCasesPanel();
  applyTranslations(screen);
  loadCases();
}

async function loadCases() {
  const grid = screen.querySelector("#cases-grid");
  const count = screen.querySelector("#cases-count");
  if (!grid) return;
  try {
    const result = await api.listCases();
    casesCache = result.cases || [];
    if (count) count.textContent = countText(casesCache.length, "common.oneCase", "common.caseCount");
    if (!casesCache.length) {
      grid.innerHTML = `<div class="empty-state">
        <span class="empty-icon">${icon("folder-open")}</span>
        <h3>${escapeHtml(t("cases.emptyTitle"))}</h3>
        <p>${escapeHtml(t("cases.emptyBody"))}</p>
        <button type="button" class="button primary" data-app-action="new-case">
          ${icon("plus")}<span>${escapeHtml(t("cases.new"))}</span>
        </button>
      </div>`;
      return;
    }
    grid.innerHTML = casesCache.map(caseCard).join("");
    applyTranslations(grid);
  } catch (error) {
    grid.innerHTML = `<div class="empty-state">
      <span class="empty-icon">${icon("circle-alert")}</span>
      <p>${escapeHtml(errorLabel(error))}</p>
      <button type="button" class="button outline" data-app-action="reload-cases">
        ${icon("rotate-ccw")}<span>${escapeHtml(t("common.retry"))}</span>
      </button>
    </div>`;
  }
}

function openNewCaseDialog() {
  if (incognito) return;
  const body = document.createElement("div");
  body.className = "form-stack";
  body.innerHTML = `
    <label class="field">
      <span>${escapeHtml(t("cases.titleField"))}</span>
      <input id="new-case-title" class="input" maxlength="200" autocomplete="off"
             placeholder="${escapeHtml(t("cases.titlePlaceholder"))}">
    </label>
    <label class="field">
      <span>${escapeHtml(t("cases.descriptionField"))} <em>${escapeHtml(t("common.optional"))}</em></span>
      <textarea id="new-case-description" class="textarea" rows="3" maxlength="5000"
                placeholder="${escapeHtml(t("cases.descriptionPlaceholder"))}"></textarea>
    </label>
    <p class="form-error" id="new-case-error" hidden></p>`;
  const modal = openModal({
    title: t("cases.newTitle"),
    subtitle: t("cases.newSubtitle"),
    body,
    actions: [
      { label: t("common.cancel"), kind: "outline" },
      {
        label: t("common.create"),
        kind: "primary",
        onClick: async ({ close }) => {
          const title = modal.layer.querySelector("#new-case-title").value.trim();
          const description = modal.layer.querySelector("#new-case-description").value.trim();
          const errorNode = modal.layer.querySelector("#new-case-error");
          if (!title) {
            errorNode.hidden = false;
            errorNode.textContent = t("cases.titleRequired");
            modal.layer.querySelector("#new-case-title").focus();
            return;
          }
          try {
            const result = await api.createCase(title, description);
            casesCache = [result.case, ...casesCache];
            close();
            openWorkspace(result.case);
          } catch (error) {
            errorNode.hidden = false;
            errorNode.textContent = errorLabel(error);
          }
        }
      }
    ],
    onMount: ({ layer }) => {
      layer.querySelector("#new-case-title").focus();
      layer.querySelector("#new-case-title").addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          layer.querySelector(".modal-actions .button.primary")?.click();
        }
      });
    }
  });
}

function openRenameDialog(caseInfo) {
  const body = document.createElement("div");
  body.className = "form-stack";
  body.innerHTML = `
    <label class="field">
      <span>${escapeHtml(t("cases.titleField"))}</span>
      <input id="rename-case-title" class="input" maxlength="200" value="${escapeHtml(caseInfo.title)}">
    </label>
    <p class="form-error" id="rename-case-error" hidden></p>`;
  const modal = openModal({
    title: t("cases.renameTitle"),
    body,
    actions: [
      { label: t("common.cancel"), kind: "outline" },
      {
        label: t("common.save"),
        kind: "primary",
        onClick: async ({ close }) => {
          const title = modal.layer.querySelector("#rename-case-title").value.trim();
          const errorNode = modal.layer.querySelector("#rename-case-error");
          if (!title) {
            errorNode.hidden = false;
            errorNode.textContent = t("cases.titleRequired");
            return;
          }
          try {
            await api.patchCase(caseInfo.id, { title });
            close();
            loadCases();
            if (currentCase?.id === caseInfo.id) {
              currentCase.title = title;
              const titleNode = screen.querySelector("#case-title");
              if (titleNode) titleNode.textContent = title;
            }
          } catch (error) {
            errorNode.hidden = false;
            errorNode.textContent = errorLabel(error);
          }
        }
      }
    ],
    onMount: ({ layer }) => layer.querySelector("#rename-case-title").select()
  });
}

async function deleteCase(caseInfo) {
  const confirmed = await confirmDialog({
    title: t("cases.deleteTitle"),
    message: t("cases.deleteBody", { title: caseInfo.title }),
    confirmLabel: t("cases.delete"),
    danger: true
  });
  if (!confirmed) return;
  try {
    await api.deleteCase(caseInfo.id);
    showToast(t("cases.deleted"), { kind: "success" });
    loadCases();
  } catch (error) {
    showToast(errorLabel(error), { kind: "error" });
  }
}

async function exportCase(caseInfo) {
  try {
    const result = await api.getCase(caseInfo.id);
    const exported = await api.exportCase(caseInfo.id, caseExportPayload(result.case));
    showToast(t("graph.exported"), { kind: "success", detail: exported.path, duration: 8000 });
  } catch (error) {
    showToast(errorLabel(error), { kind: "error" });
  }
}

function importCaseFile() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json,.json";
  input.addEventListener("change", async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      const payload = JSON.parse(await readFileText(file));
      const result = await api.importCase(payload);
      showToast(t("cases.imported"), { kind: "success" });
      openWorkspace(result.case);
    } catch (error) {
      if (error instanceof SyntaxError) showToast(t("cases.importFailed"), { kind: "error" });
      else showToast(errorLabel(error), { kind: "error" });
    }
  });
  input.click();
}

function destroyWorkspace() {
  if (workspace) {
    workspace.destroy();
    workspace = null;
  }
}

function discardChanges() {
  if (workspace) workspace.dirty = false;
  graphSnapshot = null;
}

function leaveCurrentWorkspace(action) {
  if (workspace?.hasChanges) {
    return confirmDialog({
      title: t("common.notSaved"),
      message: t("graph.unsavedLeave"),
      confirmLabel: t("common.confirm"),
      danger: true
    }).then((confirmed) => {
      if (!confirmed) return false;
      discardChanges();
      action();
      return true;
    });
  }
  action();
  return Promise.resolve(true);
}

function goCases() {
  if (incognito) return;
  leaveCurrentWorkspace(() => {
    destroyWorkspace();
    graphSnapshot = null;
    currentCase = null;
    renderCasesScreen();
  });
}

function openWorkspace(caseData, options = {}) {
  destroyWorkspace();
  if (!options.restore) graphSnapshot = null;
  currentCase = caseData;
  currentScreen = "graph";
  setActiveNav("graph");
  screen.innerHTML = renderGraphScreen(caseData, incognito);
  setGraphPanel();
  applyTranslations(screen);
  graphStats = { nodes: (caseData.nodes || []).length, edges: (caseData.edges || []).length };
  updateGraphFooter(graphStats);
  workspace = new GraphWorkspace({
    root: screen,
    incognito,
    caseData,
    callbacks: {
      onBack: () => goCases(),
      onTogglePanel: () => togglePanel(),
      onCountsChange: (stats) => updateGraphFooter(stats),
      onCaseSaved: () => {}
    }
  });
  workspace.mount();
  if (options.dirty) {
    workspace.dirty = true;
    workspace.updateStatus("unsaved");
  }
  setPanelOpen(window.matchMedia("(min-width: 1080px)").matches);
}

function stashGraph() {
  if (currentScreen !== "graph" || !workspace || !currentCase) return;
  graphSnapshot = {
    ...workspace.snapshot(),
    id: currentCase.id,
    dirty: workspace.hasChanges
  };
  destroyWorkspace();
  currentCase = null;
}

function openIncognitoWorkspace() {
  currentScreen = "graph";
  setActiveNav("graph");
  const caseData = {
    id: null,
    title: t("graph.untitled"),
    description: "",
    revision: 0,
    nodes: [],
    edges: []
  };
  openWorkspace(caseData);
}

function refreshGraphChrome() {
  if (currentScreen !== "graph") return;
  setGraphPanel();
  updateGraphFooter();
}

function handleAppAction(action, element) {
  const caseId = element.dataset.caseId;
  const caseInfo = casesCache.find((item) => item.id === caseId);
  switch (action) {
    case "new-case":
      openNewCaseDialog();
      break;
    case "import-case":
      importCaseFile();
      break;
    case "reload-cases":
      loadCases();
      break;
    case "open-case":
      if (caseInfo) openCase(caseInfo);
      break;
    case "export-case":
      if (caseInfo) exportCase(caseInfo);
      break;
    case "rename-case":
      if (caseInfo) openRenameDialog(caseInfo);
      break;
    case "delete-case":
      if (caseInfo) deleteCase(caseInfo);
      break;
    case "exit-incognito":
      leaveCurrentWorkspace(() => window.location.assign("/login/"));
      break;
    case "logout":
      logout();
      break;
    case "add-user":
      openAddUserDialog();
      break;
    case "reload-users":
      loadUsers();
      break;
    case "retry-session":
      window.location.reload();
      break;
  }
}

async function openCase(caseInfo) {
  try {
    const result = await api.getCase(caseInfo.id);
    leaveCurrentWorkspace(() => openWorkspace(result.case));
  } catch (error) {
    showToast(errorLabel(error), { kind: "error" });
  }
}

async function logout() {
  if (workspace?.hasChanges || graphSnapshot?.dirty) {
    const confirmed = await confirmDialog({
      title: t("common.notSaved"),
      message: t("graph.unsavedLeave"),
      confirmLabel: t("nav.logout"),
      danger: true
    });
    if (!confirmed) return;
    discardChanges();
  }
  try {
    await api.logout();
  } catch (error) {}
  window.location.assign("/login/");
}

function setSettingsPanel() {
  setPanel({
    eyebrow: t("settings.eyebrow"),
    title: t("settings.account"),
    body: `<div class="panel-profile">
      <span class="avatar large">${escapeHtml(initials(user?.username))}</span>
      <strong>${escapeHtml(user?.username || "")}</strong>
      <span class="badge">${escapeHtml(user?.isAdmin ? t("common.admin") : t("common.investigator"))}</span>
      <p class="panel-note">${escapeHtml(t("settings.localNote"))}</p>
    </div>`,
    footer: userFooter()
  });
}

function renderSettingsScreen() {
  currentScreen = "settings";
  setActiveNav("settings");
  const theme = getTheme();
  const language = getLanguage();
  const shortcuts = getShortcuts();
  screen.innerHTML = `<div class="page-scroll">
    <div class="page page-narrow">
      <header class="page-head">
        <div>
          <p class="eyebrow">${escapeHtml(t("settings.eyebrow"))}</p>
          <h1>${escapeHtml(t("settings.title"))}</h1>
          <p class="page-subtitle">${escapeHtml(t("settings.subtitle"))}</p>
        </div>
      </header>

      <div class="settings-stack">
        <section class="card settings-card">
          <div class="card-head">
            <h2>${escapeHtml(t("settings.account"))}</h2>
            <p>${escapeHtml(t("settings.accountDesc"))}</p>
          </div>
          <div class="detail-grid">
            <div class="detail-row"><span>${escapeHtml(t("settings.username"))}</span><strong>${escapeHtml(user?.username || "")}</strong></div>
            <div class="detail-row"><span>${escapeHtml(t("settings.role"))}</span><strong>${escapeHtml(user?.isAdmin ? t("common.admin") : t("common.investigator"))}</strong></div>
            <div class="detail-row"><span>${escapeHtml(t("settings.joined"))}</span><strong>${escapeHtml(formatDate(user?.dateJoined))}</strong></div>
          </div>
        </section>

        <section class="card settings-card">
          <div class="card-head">
            <h2>${escapeHtml(t("settings.security"))}</h2>
            <p>${escapeHtml(t("settings.securityDesc"))}</p>
          </div>
          <form class="form-stack" id="password-form" novalidate>
            <label class="field">
              <span>${escapeHtml(t("settings.currentPassword"))}</span>
              <input class="input" id="current-password" type="password" autocomplete="current-password">
            </label>
            <div class="form-grid">
              <label class="field">
                <span>${escapeHtml(t("settings.newPassword"))}</span>
                <input class="input" id="new-password" type="password" autocomplete="new-password">
              </label>
              <label class="field">
                <span>${escapeHtml(t("settings.confirmPassword"))}</span>
                <input class="input" id="confirm-password" type="password" autocomplete="new-password">
              </label>
            </div>
            <p class="form-error" id="password-error" hidden></p>
            <p class="form-success" id="password-success" hidden>${escapeHtml(t("settings.passwordUpdated"))}</p>
            <div class="form-actions">
              <button type="submit" class="button primary" id="password-submit">
                ${icon("key-round")}<span>${escapeHtml(t("settings.updatePassword"))}</span>
              </button>
            </div>
          </form>
        </section>

        <section class="card settings-card">
          <div class="card-head">
            <h2>${escapeHtml(t("settings.appearance"))}</h2>
            <p>${escapeHtml(t("settings.appearanceDesc"))}</p>
          </div>
          <div class="choice-group">
            <span class="choice-label">${escapeHtml(t("settings.theme"))}</span>
            <div class="segmented">
              <button type="button" class="segment ${theme === "light" ? "is-active" : ""}" data-theme-choice="light">
                ${icon("sun")}<span>${escapeHtml(t("settings.light"))}</span>
              </button>
              <button type="button" class="segment ${theme === "dark" ? "is-active" : ""}" data-theme-choice="dark">
                ${icon("moon")}<span>${escapeHtml(t("settings.dark"))}</span>
              </button>
            </div>
          </div>
          <div class="choice-group">
            <span class="choice-label">${escapeHtml(t("settings.language"))}</span>
            <div class="segmented">
              <button type="button" class="segment ${language === "en-US" ? "is-active" : ""}" data-language-choice="en-US">
                <span>${escapeHtml(t("settings.english"))}</span>
              </button>
              <button type="button" class="segment ${language === "ar-SA" ? "is-active" : ""}" data-language-choice="ar-SA">
                <span>${escapeHtml(t("settings.arabic"))}</span>
              </button>
            </div>
          </div>
        </section>

        <section class="card settings-card">
          <div class="card-head">
            <h2>${escapeHtml(t("settings.shortcuts"))}</h2>
            <p>${escapeHtml(t("settings.shortcutsDesc"))}</p>
          </div>
          <div class="shortcut-grid">
            <label class="shortcut-field" for="shortcut-select">
              <span>${escapeHtml(t("settings.selectShortcut"))}</span>
              <input class="shortcut-input" id="shortcut-select" data-shortcut-action="select"
                     value="${escapeHtml(shortcuts.select.toUpperCase())}" maxlength="1"
                     autocomplete="off" spellcheck="false" aria-describedby="shortcut-hint">
            </label>
            <label class="shortcut-field" for="shortcut-connect">
              <span>${escapeHtml(t("settings.connectShortcut"))}</span>
              <input class="shortcut-input" id="shortcut-connect" data-shortcut-action="connect"
                     value="${escapeHtml(shortcuts.connect.toUpperCase())}" maxlength="1"
                     autocomplete="off" spellcheck="false" aria-describedby="shortcut-hint">
            </label>
          </div>
          <p class="field-hint" id="shortcut-hint">${escapeHtml(t("settings.shortcutHint"))}</p>
          <p class="form-error" id="shortcut-error" hidden></p>
          <div class="shortcut-actions">
            <button type="button" class="button outline small" data-shortcut-reset>
              ${icon("rotate-ccw", "directional")}<span>${escapeHtml(t("settings.shortcutsReset"))}</span>
            </button>
          </div>
        </section>

        <section class="card settings-card">
          <div class="card-head">
            <h2>${escapeHtml(t("settings.about"))}</h2>
            <p>${escapeHtml(t("settings.aboutDesc"))}</p>
          </div>
          <div class="detail-grid">
            <div class="detail-row"><span>${escapeHtml(t("settings.version"))}</span><strong>${VERSION}</strong></div>
            <div class="detail-row"><span>${escapeHtml(t("settings.runtime"))}</span><strong>${escapeHtml(t("settings.runtimeValue"))}</strong></div>
          </div>
          <p class="settings-note">${escapeHtml(t("settings.localNote"))}</p>
          <div class="settings-footer">
            <div>
              <strong>${escapeHtml(t("settings.logout"))}</strong>
              <p>${escapeHtml(t("settings.logoutDesc"))}</p>
            </div>
            <button type="button" class="button outline danger-text" data-app-action="logout">
              ${icon("log-out", "directional")}<span>${escapeHtml(t("settings.logout"))}</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  </div>`;
  setSettingsPanel();
  applyTranslations(screen);
  bindSettingsForm();
}

function bindSettingsForm() {
  bindShortcutSettings();
  const form = screen.querySelector("#password-form");
  if (!form) return;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const current = form.querySelector("#current-password").value;
    const next = form.querySelector("#new-password").value;
    const confirm = form.querySelector("#confirm-password").value;
    const errorNode = form.querySelector("#password-error");
    const successNode = form.querySelector("#password-success");
    const submit = form.querySelector("#password-submit");
    errorNode.hidden = true;
    successNode.hidden = true;
    if (next.length < 8) {
      errorNode.hidden = false;
      errorNode.textContent = t("settings.passwordShort");
      return;
    }
    if (next !== confirm) {
      errorNode.hidden = false;
      errorNode.textContent = t("settings.passwordMismatch");
      return;
    }
    submit.disabled = true;
    try {
      await api.changePassword(current, next);
      form.reset();
      successNode.hidden = false;
      showToast(t("settings.passwordUpdated"), { kind: "success" });
    } catch (error) {
      errorNode.hidden = false;
      errorNode.textContent = error.code === "invalid_current_password"
        ? t("settings.wrongPassword")
        : errorLabel(error);
    } finally {
      submit.disabled = false;
    }
  });
  screen.querySelectorAll("[data-theme-choice]").forEach((button) => {
    button.addEventListener("click", () => {
      applyTheme(button.dataset.themeChoice, { persist: !incognito });
      screen.querySelectorAll("[data-theme-choice]").forEach((item) => {
        item.classList.toggle("is-active", item === button);
      });
    });
  });
  screen.querySelectorAll("[data-language-choice]").forEach((button) => {
    button.addEventListener("click", () => {
      setLanguage(button.dataset.languageChoice, { persist: !incognito });
    });
  });
}

function bindShortcutSettings() {
  const inputs = Array.from(screen.querySelectorAll("[data-shortcut-action]"));
  if (!inputs.length) return;
  const errorNode = screen.querySelector("#shortcut-error");
  const showError = (message = "") => {
    if (!errorNode) return;
    errorNode.hidden = !message;
    errorNode.textContent = message;
  };
  inputs.forEach((input) => {
    const action = input.dataset.shortcutAction;
    input.addEventListener("keydown", (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.length !== 1) return;
      event.preventDefault();
      input.value = event.key.toUpperCase();
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    input.addEventListener("input", () => {
      const value = input.value.trim();
      if (!value) {
        showError();
        return;
      }
      const key = value.slice(-1);
      if (!/^[a-z0-9]$/i.test(key)) {
        showError(t("settings.shortcutInvalid"));
        input.value = getShortcuts()[action].toUpperCase();
        return;
      }
      input.value = key.toUpperCase();
      if (!updateShortcut(action, key, { persist: !incognito })) {
        showError(t("settings.shortcutConflict"));
        input.value = getShortcuts()[action].toUpperCase();
        return;
      }
      showError();
      showToast(t("settings.shortcutSaved"), { kind: "success" });
    });
    input.addEventListener("blur", () => {
      showError();
      input.value = getShortcuts()[action].toUpperCase();
    });
  });
  screen.querySelector("[data-shortcut-reset]")?.addEventListener("click", () => {
    resetShortcuts({ persist: !incognito });
    const shortcuts = getShortcuts();
    inputs.forEach((input) => {
      input.value = shortcuts[input.dataset.shortcutAction].toUpperCase();
    });
    showError();
    showToast(t("settings.shortcutsResetToast"), { kind: "success" });
  });
}

let usersCache = [];
let graphSnapshot = null;

function setUsersPanel() {
  setPanel({
    eyebrow: t("users.eyebrow"),
    title: t("users.title"),
    body: `<div class="panel-menu">
      <button type="button" class="panel-menu-item" data-app-action="add-user">
        ${icon("user-plus")}<span>${escapeHtml(t("users.add"))}</span>
      </button>
    </div>
    <p class="panel-note">${escapeHtml(t("users.subtitle"))}</p>
    <p class="panel-note">${escapeHtml(t("users.administratorHint"))}</p>`,
    footer: userFooter()
  });
}

function renderUsersScreen() {
  if (!isAdmin) {
    goCases();
    return;
  }
  currentScreen = "users";
  setActiveNav("users");
  screen.innerHTML = `<div class="page-scroll">
    <div class="page page-narrow">
      <header class="page-head">
        <div>
          <p class="eyebrow">${escapeHtml(t("users.eyebrow"))}</p>
          <h1>${escapeHtml(t("users.title"))}</h1>
          <p class="page-subtitle">${escapeHtml(t("users.subtitle"))}</p>
        </div>
        <div class="page-actions">
          <button type="button" class="button primary" data-app-action="add-user">
            ${icon("user-plus")}<span>${escapeHtml(t("users.add"))}</span>
          </button>
        </div>
      </header>
      <section class="content-section">
        <div class="users-list" id="users-list">
          <div class="user-skeleton"></div>
          <div class="user-skeleton"></div>
        </div>
      </section>
    </div>
  </div>`;
  setUsersPanel();
  applyTranslations(screen);
  bindUsersList(screen.querySelector("#users-list"));
  loadUsers();
}

async function loadUsers() {
  const list = screen.querySelector("#users-list");
  if (!list) return;
  try {
    const result = await api.listUsers();
    usersCache = result.users || [];
    list.innerHTML = usersCache.map(userRow).join("");
    applyTranslations(list);
  } catch (error) {
    list.innerHTML = `<div class="empty-state">
      <span class="empty-icon">${icon("circle-alert")}</span>
      <p>${escapeHtml(errorLabel(error))}</p>
      <button type="button" class="button outline" data-app-action="reload-users">
        ${icon("rotate-ccw")}<span>${escapeHtml(t("common.retry"))}</span>
      </button>
    </div>`;
  }
}

function userRow(entry) {
  const self = entry.id === user?.id;
  const reset = self
    ? ""
    : `<button type="button" class="icon-button small" data-user-action="reset" data-user-id="${entry.id}"
              data-tooltip="users.reset" data-i18n-aria="users.reset" aria-label="Reset password">${icon("key-round")}</button>`;
  const remove = self
    ? ""
    : `<button type="button" class="icon-button small danger-text" data-user-action="delete" data-user-id="${entry.id}"
              data-tooltip="users.delete" data-i18n-aria="users.delete" aria-label="Delete user">${icon("trash-2")}</button>`;
  return `<article class="user-row">
    <span class="avatar">${escapeHtml(initials(entry.username))}</span>
    <div class="user-main">
      <div class="user-name-line">
        <strong>${escapeHtml(entry.username)}</strong>
        <span class="badge ${entry.isAdmin ? "badge-accent" : ""}">${escapeHtml(entry.isAdmin ? t("common.admin") : t("common.investigator"))}</span>
        ${self ? `<span class="badge">${escapeHtml(t("users.you"))}</span>` : ""}
      </div>
      <span class="user-meta">${escapeHtml(t("common.member", { date: formatDate(entry.dateJoined) }))}</span>
    </div>
    <div class="user-case-count">
      <strong>${entry.caseCount}</strong>
      <span>${escapeHtml(t("users.cases"))}</span>
    </div>
    <div class="user-actions">${reset}${remove}</div>
  </article>`;
}

function bindUsersList(list) {
  list.addEventListener("click", (event) => {
    const button = event.target.closest("[data-user-action]");
    if (!button) return;
    const entry = usersCache.find((item) => String(item.id) === button.dataset.userId);
    if (!entry) return;
    if (button.dataset.userAction === "reset") openResetPasswordDialog(entry);
    else if (button.dataset.userAction === "delete") deleteUser(entry);
  });
}

function openAddUserDialog() {
  const body = document.createElement("div");
  body.className = "form-stack";
  body.innerHTML = `
    <label class="field">
      <span>${escapeHtml(t("users.username"))}</span>
      <input id="add-user-name" class="input" maxlength="150" autocomplete="off" spellcheck="false">
    </label>
    <div class="form-grid">
      <label class="field">
        <span>${escapeHtml(t("users.password"))}</span>
        <input id="add-user-password" class="input" type="password" autocomplete="new-password">
      </label>
      <label class="field">
        <span>${escapeHtml(t("users.confirmPassword"))}</span>
        <input id="add-user-confirm" class="input" type="password" autocomplete="new-password">
      </label>
    </div>
    <label class="checkbox-row">
      <input id="add-user-admin" type="checkbox">
      <span>
        <strong>${escapeHtml(t("users.administrator"))}</strong>
        <small>${escapeHtml(t("users.administratorHint"))}</small>
      </span>
    </label>
    <p class="form-error" id="add-user-error" hidden></p>`;
  const modal = openModal({
    title: t("users.addTitle"),
    subtitle: t("users.addSubtitle"),
    body,
    actions: [
      { label: t("common.cancel"), kind: "outline" },
      {
        label: t("common.create"),
        kind: "primary",
        onClick: async ({ close }) => {
          const name = modal.layer.querySelector("#add-user-name").value.trim();
          const password = modal.layer.querySelector("#add-user-password").value;
          const confirm = modal.layer.querySelector("#add-user-confirm").value;
          const isAdminNew = modal.layer.querySelector("#add-user-admin").checked;
          const errorNode = modal.layer.querySelector("#add-user-error");
          errorNode.hidden = true;
          if (!name) {
            errorNode.hidden = false;
            errorNode.textContent = t("users.usernameRequired");
            return;
          }
          if (password.length < 8) {
            errorNode.hidden = false;
            errorNode.textContent = t("users.passwordShort");
            return;
          }
          if (password !== confirm) {
            errorNode.hidden = false;
            errorNode.textContent = t("users.passwordMismatch");
            return;
          }
          try {
            await api.createUser(name, password, isAdminNew);
            close();
            showToast(t("users.created"), { kind: "success" });
            loadUsers();
          } catch (error) {
            errorNode.hidden = false;
            errorNode.textContent = error.code === "username_taken"
              ? t("users.usernameTaken")
              : errorLabel(error);
          }
        }
      }
    ],
    onMount: ({ layer }) => layer.querySelector("#add-user-name").focus()
  });
}

function openResetPasswordDialog(entry) {
  const body = document.createElement("div");
  body.className = "form-stack";
  body.innerHTML = `
    <div class="form-grid">
      <label class="field">
        <span>${escapeHtml(t("users.newPassword"))}</span>
        <input id="reset-password" class="input" type="password" autocomplete="new-password">
      </label>
      <label class="field">
        <span>${escapeHtml(t("users.confirmNewPassword"))}</span>
        <input id="reset-password-confirm" class="input" type="password" autocomplete="new-password">
      </label>
    </div>
    <p class="form-error" id="reset-error" hidden></p>`;
  const modal = openModal({
    title: t("users.resetTitle"),
    subtitle: t("users.resetSubtitle", { name: entry.username }),
    body,
    actions: [
      { label: t("common.cancel"), kind: "outline" },
      {
        label: t("users.savePassword"),
        kind: "primary",
        onClick: async ({ close }) => {
          const password = modal.layer.querySelector("#reset-password").value;
          const confirm = modal.layer.querySelector("#reset-password-confirm").value;
          const errorNode = modal.layer.querySelector("#reset-error");
          errorNode.hidden = true;
          if (password.length < 8) {
            errorNode.hidden = false;
            errorNode.textContent = t("users.passwordShort");
            return;
          }
          if (password !== confirm) {
            errorNode.hidden = false;
            errorNode.textContent = t("users.passwordMismatch");
            return;
          }
          try {
            await api.resetUserPassword(entry.id, password);
            close();
            showToast(t("users.resetDone"), { kind: "success" });
          } catch (error) {
            errorNode.hidden = false;
            errorNode.textContent = errorLabel(error);
          }
        }
      }
    ],
    onMount: ({ layer }) => layer.querySelector("#reset-password").focus()
  });
}

async function deleteUser(entry) {
  const confirmed = await confirmDialog({
    title: t("users.deleteTitle"),
    message: `${t("users.deleteBody", { name: entry.username })} ${t("users.deleteCaseWarning")}`,
    confirmLabel: t("users.delete"),
    danger: true
  });
  if (!confirmed) return;
  try {
    await api.deleteUser(entry.id);
    showToast(t("users.deleted"), { kind: "success" });
    loadUsers();
  } catch (error) {
    showToast(errorLabel(error), { kind: "error" });
  }
}

async function navigateTo(target) {
  if (target === currentScreen) return;
  if (target === "graph") {
    if (graphSnapshot) {
      const snapshot = graphSnapshot;
      graphSnapshot = null;
      openWorkspace(snapshot, { restore: true, dirty: snapshot.dirty });
    } else if (incognito) {
      openIncognitoWorkspace();
    } else {
      goCases();
    }
    return;
  }
  if (target === "cases") {
    if (currentScreen === "graph") {
      goCases();
      return;
    }
    if (graphSnapshot) {
      if (graphSnapshot.dirty) {
        const confirmed = await confirmDialog({
          title: t("common.notSaved"),
          message: t("graph.unsavedLeave"),
          confirmLabel: t("common.confirm"),
          danger: true
        });
        if (!confirmed) return;
      }
      graphSnapshot = null;
    }
    destroyWorkspace();
    currentCase = null;
    renderCasesScreen();
    return;
  }
  if (target === "users" && !isAdmin) return;
  if (currentScreen === "graph") stashGraph();
  destroyWorkspace();
  currentCase = null;
  if (target === "settings") renderSettingsScreen();
  else if (target === "users") renderUsersScreen();
}

function setupIncognitoChrome() {
  shell
    .querySelectorAll('[data-nav="cases"], [data-nav="settings"], [data-nav="users"], .account-only, .admin-only')
    .forEach((element) => element.remove());
  document.title = `OctoSINT — ${t("common.incognito")}`;
}

function refreshForLanguage() {
  if (currentScreen === "cases") renderCasesScreen();
  else if (currentScreen === "settings") renderSettingsScreen();
  else if (currentScreen === "users") renderUsersScreen();
  else if (currentScreen === "graph") refreshGraphChrome();
  applyTranslations();
}

function setupShell() {
  shell.querySelectorAll("[data-nav]").forEach((button) => {
    button.addEventListener("click", () => navigateTo(button.dataset.nav));
  });
  document.getElementById("brand-home")?.addEventListener("click", (event) => {
    event.preventDefault();
    if (!incognito) navigateTo("cases");
  });
  document.getElementById("context-close")?.addEventListener("click", () => setPanelOpen(false));
  document.getElementById("panel-reopen")?.addEventListener("click", () => setPanelOpen(true));
  document.getElementById("theme-toggle")?.addEventListener("click", () => {
    toggleTheme({ persist: !incognito });
  });
  document.getElementById("lang-toggle")?.addEventListener("click", () => {
    setLanguage(getLanguage() === "ar-SA" ? "en-US" : "ar-SA", { persist: !incognito });
  });
  document.getElementById("logout-button")?.addEventListener("click", () => logout());
  shell.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-app-action]");
    if (!trigger) return;
    event.preventDefault();
    handleAppAction(trigger.dataset.appAction, trigger);
  });
  window.addEventListener("beforeunload", (event) => {
    if (workspace?.hasChanges || graphSnapshot?.dirty) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  window.addEventListener("octolangchange", refreshForLanguage);
}

async function boot() {
  setupShell();
  if (incognito) {
    setupIncognitoChrome();
    openIncognitoWorkspace();
    applyTranslations();
    return;
  }
  try {
    const result = await api.session();
    user = result.user;
    if (!user.isAdmin) shell.querySelectorAll(".admin-only").forEach((element) => element.remove());
    if (window.matchMedia("(min-width: 1080px)").matches) {
      setPanelOpen(true);
    } else {
      setPanelOpen(false);
    }
    renderCasesScreen();
    applyTranslations();
  } catch (error) {
    if (error.status === 401) return;
    setPanel({ eyebrow: "", title: "OctoSINT", body: "", footer: "" });
    screen.innerHTML = `<div class="page-error">
      <span class="empty-icon">${icon("circle-alert")}</span>
      <h1>${escapeHtml(t("common.error"))}</h1>
      <p>${escapeHtml(t("common.retry"))}</p>
      <button type="button" class="button primary" data-app-action="retry-session">
        ${icon("rotate-ccw")}<span>${escapeHtml(t("common.retry"))}</span>
      </button>
    </div>`;
  }
}

boot();
