import { api } from "./api.js?v=20261218";
import { NODE_COLORS, NODE_TYPES, RELATIONS, nodeType, typeLabel } from "./config.js?v=20261218";
import { applyTranslations, getLanguage, t } from "./i18n.js?v=20261218";
import { graphStyle } from "./graph-style.js?v=20261218";
import { renderEdgeInspector, renderNodeInspector } from "./graph-renderers.js?v=20261218";
import { getShortcuts } from "./shortcuts.js?v=20261218";
import {
  confirmDialog,
  debounce,
  downloadJSON,
  errorLabel,
  escapeHtml,
  icon,
  nodeBadge,
  nodeIconImage,
  openModal,
  readFileDataUrl,
  readFileText,
  showToast,
  slugify,
  uid
} from "./ui.js?v=20261218";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_GALLERY_PHOTOS = 12;
const MAX_GALLERY_BYTES = 24 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const SAFE_IMAGE = /^data:image\/(?:png|jpeg|webp|gif);base64,/i;

function safeImage(value) {
  const source = String(value || "");
  return SAFE_IMAGE.test(source) ? source : "";
}

function imageList(value) {
  return Array.isArray(value) ? value.map(safeImage).filter(Boolean) : [];
}

function modelPosition(cy, rendered) {
  const pan = cy.pan();
  const zoom = cy.zoom();
  return { x: (rendered.x - pan.x) / zoom, y: (rendered.y - pan.y) / zoom };
}

function canvasPoint(cy, event) {
  const rect = cy.container().getBoundingClientRect();
  return modelPosition(cy, { x: event.clientX - rect.left, y: event.clientY - rect.top });
}

function nodeData(node) {
  return {
    id: node.id(),
    label: node.data("label"),
    type: node.data("type"),
    x: Math.round(node.position("x") * 100) / 100,
    y: Math.round(node.position("y") * 100) / 100,
    properties: node.data("properties") || {},
    notes: node.data("notes") || "",
    tags: node.data("tags") || [],
    sources: node.data("sources") || []
  };
}

export class GraphWorkspace {
  constructor({ root, incognito = false, caseData, callbacks = {} }) {
    this.root = root;
    this.incognito = incognito;
    this.callbacks = callbacks;
    this.case = caseData || {
      id: null,
      title: incognito ? t("graph.untitled") : "",
      description: "",
      revision: 0
    };
    this.cy = null;
    this.dirty = false;
    this.saving = false;
    this.connectStage = null;
    this.connectSource = null;
    this.searchMatches = [];
    this.abort = new AbortController();
    this.inspectorOpen = false;
    this.labelEditor = null;
  }

  mount() {
    const scope = this.root;
    this.dom = {
      title: scope.querySelector("#case-title"),
      status: scope.querySelector("#save-status"),
      save: scope.querySelector("#graph-save"),
      saveLabel: scope.querySelector("#save-label"),
      stage: scope.querySelector("#graph-stage"),
      canvas: scope.querySelector("#graph-canvas"),
      empty: scope.querySelector("#graph-empty"),
      hint: scope.querySelector("#connect-hint"),
      inspector: scope.querySelector("#graph-inspector"),
      deleteSelection: scope.querySelector("#delete-selection"),
      layoutPicker: scope.querySelector(".layout-picker"),
      layoutToggle: scope.querySelector("#layout-toggle"),
      layoutMenu: scope.querySelector("#layout-menu"),
      searchInput: scope.querySelector("#graph-search-input"),
      searchWrap: scope.querySelector("#graph-search-wrap"),
      searchResults: scope.querySelector("#graph-search-results"),
      searchClear: scope.querySelector("#graph-search-clear")
    };
    this.dom.title.textContent = this.case.title || t("graph.untitled");
    this.bindActions();
    this.bindInspector();
    this.bindSearch();
    this.bindKeyboard();
    this.bindPalette();
    this.createGraph();
    this.loadElements();
    this.refreshStyle();
    this.updateShortcutHints();
    window.addEventListener("octothemechange", () => this.refreshStyle(), { signal: this.abort.signal });
    window.addEventListener("octolangchange", () => this.refreshLanguage(), { signal: this.abort.signal });
    window.addEventListener("octoshortcutschange", () => this.updateShortcutHints(), { signal: this.abort.signal });
  }

  bindActions() {
    const signal = this.abort.signal;
    this.root.addEventListener(
      "click",
      (event) => {
        const action = event.target.closest("[data-action]");
        if (!action) return;
        event.preventDefault();
        this.handleAction(action.dataset.action, action, event);
      },
      { signal }
    );
    document.addEventListener(
      "click",
      (event) => {
        if (!event.target.closest(".layout-picker")) this.closeLayoutMenu();
      },
      { signal }
    );
  }

  handleAction(action, element, event) {
    switch (action) {
      case "back":
        this.callbacks.onBack?.();
        break;
      case "save":
        this.save();
        break;
      case "export":
        this.exportCase();
        break;
      case "import":
        this.importFile();
        break;
      case "select-tool":
        this.setConnectMode(false);
        this.setActiveTool("select");
        break;
      case "connect-tool":
        this.toggleConnectMode();
        break;
      case "delete-selection":
        this.deleteSelection();
        break;
      case "fit":
        this.fit();
        break;
      case "toggle-layout":
        this.toggleLayoutMenu();
        break;
      case "layout":
        this.applyLayout(element.dataset.layout);
        this.closeLayoutMenu();
        break;
      case "zoom-in":
        this.zoomBy(1.25);
        break;
      case "zoom-out":
        this.zoomBy(0.8);
        break;
      case "toggle-panel":
        this.callbacks.onTogglePanel?.();
        break;
      case "search-clear":
        this.clearSearch();
        break;
      case "close-inspector":
        this.closeInspector();
        break;
      case "delete-node":
        this.requestDeleteNode();
        break;
      case "delete-edge":
        this.requestDeleteEdge();
        break;
      case "add-custom-field":
        this.addCustomField();
        break;
      case "remove-custom-field":
        this.removeCustomField(Number(element.dataset.index));
        break;
      case "upload-image":
        this.pickImage();
        break;
      case "add-photos":
        this.pickPhotos();
        break;
      case "remove-image":
        this.removeImage();
        break;
      case "remove-photo":
        this.removePhoto(Number(element.dataset.photoIndex));
        break;
      case "view-photo":
        this.viewPhoto(element.dataset.photoKind || "single", Number(element.dataset.photoIndex || 0));
        break;
      case "search-result":
        this.revealSearchResult(element.dataset.nodeId);
        break;
    }
  }

  setActiveTool(tool) {
    this.root.querySelectorAll('[data-action="select-tool"], [data-action="connect-tool"]').forEach((button) => {
      const active = (tool === "connect" && button.dataset.action === "connect-tool") ||
        (tool === "select" && button.dataset.action === "select-tool");
      button.classList.toggle("is-active", active);
    });
  }

  updateShortcutHints() {
    const shortcuts = getShortcuts();
    const select = this.root.querySelector('[data-action="select-tool"]');
    const connect = this.root.querySelector('[data-action="connect-tool"]');
    if (select) {
      select.title = `${t("graph.select")} (${shortcuts.select.toUpperCase()})`;
      select.setAttribute("aria-keyshortcuts", shortcuts.select.toUpperCase());
    }
    if (connect) {
      connect.title = `${t("graph.connect")} (${shortcuts.connect.toUpperCase()})`;
      connect.setAttribute("aria-keyshortcuts", shortcuts.connect.toUpperCase());
    }
  }

  createGraph() {
    this.cy = window.cytoscape({
      container: this.dom.canvas,
      elements: [],
      style: graphStyle(),
      wheelSensitivity: 0.22,
      boxSelectionEnabled: true,
      selectionType: "single",
      autoungrabify: false,
      autounselectify: false,
      minZoom: 0.15,
      maxZoom: 3
    });
    this.cy.on("tap", "node", (event) => this.onNodeTap(event.target, event));
    this.cy.on("tap", "edge", (event) => {
      if (this.connectStage) return;
      this.cy.edges().unselect();
      event.target.select();
    });
    this.cy.on("tap", (event) => {
      if (event.target !== this.cy) return;
      this.handleBackgroundTap();
    });
    this.cy.on("select", "node, edge", () => this.onSelectionChange());
    this.cy.on("unselect", "node, edge", () => this.onSelectionChange());
    this.cy.on("dragfree", "node", () => this.markDirty());
  }

  loadElements() {
    const data = this.case;
    const nodes = Array.isArray(data.nodes) ? data.nodes : [];
    const nodeIds = new Set(nodes.map((node) => String(node.id)));
    const elements = [];
    nodes.forEach((node) => {
      const config = nodeType(node.type);
      elements.push({
        group: "nodes",
        data: {
          id: String(node.id),
          label: node.label || t(typeLabel(node.type)),
          type: node.type,
          properties: node.properties && typeof node.properties === "object" ? node.properties : {},
          notes: node.notes || "",
          tags: Array.isArray(node.tags) ? node.tags : [],
          sources: Array.isArray(node.sources) ? node.sources : [],
          color: NODE_COLORS[config.color] || NODE_COLORS.slate,
          icon: nodeIconImage(node.type)
        },
        position: { x: Number(node.x) || 0, y: Number(node.y) || 0 }
      });
    });
    (Array.isArray(data.edges) ? data.edges : []).forEach((edge) => {
      if (!nodeIds.has(String(edge.source)) || !nodeIds.has(String(edge.target))) return;
      elements.push({
        group: "edges",
        data: {
          id: String(edge.id),
          source: String(edge.source),
          target: String(edge.target),
          label: edge.label || t("graph.newRelation"),
          notes: edge.notes || ""
        }
      });
    });
    this.cy.elements().remove();
    this.cy.add(elements);
    this.dirty = false;
    this.updateStatus("saved");
    this.updateCounts();
    this.closeInspector();
    if (this.cy.nodes().length) {
      this.fit();
    } else {
      this.updateEmpty();
    }
  }

  refreshStyle() {
    if (!this.cy) return;
    this.cy.style(graphStyle());
  }

  refreshLanguage() {
    if (!this.cy) return;
    this.cy.nodes().forEach((node) => {
      if (node.data("autoLabel")) node.data("label", t(typeLabel(node.data("type"))));
    });
    if (!this.case.title) this.dom.title.textContent = t("graph.untitled");
    this.updateStatus(this.dirty ? "unsaved" : "saved");
    this.updateShortcutHints();
    this.onSelectionChange();
  }

  updateEmpty() {
    const empty = this.cy.nodes().length === 0;
    this.dom.empty.hidden = !empty;
  }

  updateCounts() {
    if (!this.cy) return;
    const nodes = this.cy.nodes().length;
    const edges = this.cy.edges().length;
    this.updateEmpty();
    this.callbacks.onCountsChange?.({ nodes, edges });
  }

  updateStatus(state) {
    const states = {
      saved: "graph.saved",
      unsaved: "graph.unsaved",
      saving: "graph.saving",
      incognito: "common.incognito"
    };
    this.dom.status.dataset.state = state;
    this.dom.status.textContent = this.incognito && state !== "saved" ? t("graph.unsaved") : t(states[state] || "graph.saved");
    if (this.dom.save) {
      this.dom.save.disabled = this.saving || this.incognito;
      this.dom.saveLabel.textContent = this.saving ? t("graph.saving") : t("graph.save");
    }
    if (this.dom.status && this.incognito) {
      this.dom.status.title = t("graph.saveUnavailable");
    }
    this.callbacks.onDirtyChange?.({ dirty: this.dirty, saving: this.saving });
  }

  markDirty() {
    if (!this.dirty) {
      this.dirty = true;
      this.updateStatus("unsaved");
    }
  }

  get hasChanges() {
    return this.dirty;
  }

  toPayload() {
    return {
      title: this.case.title || t("graph.untitled"),
      description: this.case.description || "",
      revision: this.case.revision ?? 0,
      nodes: this.cy.nodes().map((node) => nodeData(node)),
      edges: this.cy.edges().map((edge) => ({
        id: edge.id(),
        source: edge.data("source"),
        target: edge.data("target"),
        label: edge.data("label") || t("graph.newRelation"),
        notes: edge.data("notes") || ""
      }))
    };
  }

  snapshot() {
    return this.toPayload();
  }

  async save() {
    if (this.incognito || this.saving) return;
    if (!this.case.id) {
      showToast(t("graph.noCase"), { kind: "error" });
      return;
    }
    this.saving = true;
    this.updateStatus("saving");
    try {
      const result = await api.saveCase(this.case.id, this.toPayload());
      this.case.revision = result.revision;
      this.dirty = false;
      this.saving = false;
      this.updateStatus("saved");
      showToast(t("graph.savedToast"), { kind: "success" });
      this.callbacks.onCaseSaved?.(result);
    } catch (error) {
      this.saving = false;
      this.updateStatus(this.dirty ? "unsaved" : "saved");
      if (error.code === "auth_required") return;
      if (error.code === "revision_conflict") {
        showToast(t("graph.revisionConflict"), { kind: "error", duration: 6000 });
      } else {
        showToast(errorLabel(error), { kind: "error" });
      }
    }
  }

  applyLayout(name) {
    if (!name || !this.cy || !this.cy.nodes().length) return;
    const options = {
      name,
      animate: true,
      animationDuration: 280,
      fit: true,
      padding: 60
    };
    if (name === "cose") {
      Object.assign(options, { randomize: false, nodeRepulsion: 9000, idealEdgeLength: 110, gravity: 0.35 });
    }
    if (name === "breadthfirst") {
      Object.assign(options, { directed: true, spacingFactor: 1.2 });
    }
    if (name === "grid") {
      Object.assign(options, { avoidOverlap: true, condense: false });
    }
    this.cy.layout(options).run();
    this.markDirty();
  }

  toggleLayoutMenu() {
    if (!this.dom.layoutMenu) return;
    const open = this.dom.layoutMenu.hidden;
    this.dom.layoutMenu.hidden = !open;
    this.dom.layoutPicker?.classList.toggle("is-open", open);
    this.dom.layoutToggle?.setAttribute("aria-expanded", String(open));
    if (open) this.dom.layoutMenu.querySelector("button")?.focus();
  }

  closeLayoutMenu() {
    if (!this.dom.layoutMenu || this.dom.layoutMenu.hidden) return;
    this.dom.layoutMenu.hidden = true;
    this.dom.layoutPicker?.classList.remove("is-open");
    this.dom.layoutToggle?.setAttribute("aria-expanded", "false");
    if (this.dom.layoutMenu.contains(document.activeElement)) this.dom.layoutToggle?.focus();
  }

  fit() {
    if (!this.cy) return;
    if (!this.cy.nodes().length) {
      this.cy.zoom(1);
      this.cy.pan({ x: 0, y: 0 });
      return;
    }
    this.cy.fit(this.cy.elements(), 70);
    if (this.cy.zoom() > 1.35) {
      this.cy.zoom({ level: 1.35, renderedPosition: { x: this.cy.width() / 2, y: this.cy.height() / 2 } });
      this.cy.center(this.cy.elements());
    }
  }

  zoomBy(factor) {
    if (!this.cy) return;
    const level = Math.min(3, Math.max(0.15, this.cy.zoom() * factor));
    this.cy.zoom({ level, renderedPosition: { x: this.cy.width() / 2, y: this.cy.height() / 2 } });
  }

  bindPalette() {
    const signal = this.abort.signal;
    document.addEventListener(
      "dragstart",
      (event) => {
        const tile = event.target.closest(".node-tile");
        if (!tile || !tile.dataset.nodeType) return;
        event.dataTransfer.effectAllowed = "copy";
        event.dataTransfer.setData("text/octosint-node", tile.dataset.nodeType);
        tile.classList.add("is-dragging");
      },
      { signal }
    );
    document.addEventListener(
      "dragend",
      (event) => {
        event.target.closest(".node-tile")?.classList.remove("is-dragging");
        this.dom.canvas.classList.remove("drop-target");
      },
      { signal }
    );
    document.addEventListener(
      "click",
      (event) => {
        const tile = event.target.closest(".node-tile");
        if (!tile || !this.root.isConnected) return;
        if (tile.closest(".context-panel")) {
          this.addNode(tile.dataset.nodeType, this.centerPosition());
        }
      },
      { signal }
    );
    this.dom.canvas.addEventListener(
      "dragover",
      (event) => {
        if (!Array.from(event.dataTransfer.types).includes("text/octosint-node")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        this.dom.canvas.classList.add("drop-target");
      },
      { signal }
    );
    this.dom.canvas.addEventListener(
      "dragleave",
      (event) => {
        if (!this.dom.canvas.contains(event.relatedTarget)) {
          this.dom.canvas.classList.remove("drop-target");
        }
      },
      { signal }
    );
    this.dom.canvas.addEventListener(
      "drop",
      (event) => {
        const type = event.dataTransfer.getData("text/octosint-node");
        this.dom.canvas.classList.remove("drop-target");
        if (!type) return;
        event.preventDefault();
        const position = canvasPoint(this.cy, event);
        this.addNode(type, position);
      },
      { signal }
    );
  }

  centerPosition() {
    const pan = this.cy.pan();
    const zoom = this.cy.zoom();
    const center = {
      x: (this.cy.width() / 2 - pan.x) / zoom,
      y: (this.cy.height() / 2 - pan.y) / zoom
    };
    const existing = this.cy.nodes().map((node) => node.position());
    const offsets = [
      [0, 0], [170, 0], [0, 150], [-170, 0], [0, -150],
      [150, 130], [-150, 130], [150, -130], [-150, -130],
      [320, 0], [0, 290], [-320, 0], [0, -290]
    ];
    for (const [dx, dy] of offsets) {
      const spot = { x: center.x + dx, y: center.y + dy };
      if (existing.every((position) => Math.hypot(position.x - spot.x, position.y - spot.y) > 120)) {
        return spot;
      }
    }
    const shift = existing.length % 6;
    return { x: center.x + shift * 130 - 300, y: center.y + Math.floor(existing.length / 6) * 130 };
  }

  addNode(type, position = null) {
    const config = nodeType(type);
    const nodeId = uid();
    const put = position || this.centerPosition();
    const element = this.cy.add({
      group: "nodes",
      data: {
        id: nodeId,
        label: t(typeLabel(type)),
        type,
        properties: {},
        notes: "",
        tags: [],
        sources: [],
        color: NODE_COLORS[config.color] || NODE_COLORS.slate,
        icon: nodeIconImage(type),
        autoLabel: true
      },
      position: put
    });
    this.cy.elements().unselect();
    element.select();
    this.markDirty();
    this.updateCounts();
    this.openInspector(element);
    this.updateEmpty();
    const field = this.dom.inspector.querySelector("#node-label");
    if (field) {
      field.focus();
      field.select();
    }
  }

  onNodeTap(node, event) {
    if (this.connectStage === "source") {
      this.connectSource = node;
      this.connectStage = "target";
      node.addClass("connect-source");
      this.updateConnectHint();
      return;
    }
    if (this.connectStage === "target") {
      if (this.connectSource && this.connectSource.id() !== node.id()) {
        const source = this.connectSource;
        this.exitConnectMode();
        this.openRelationDialog(source, node);
      }
      return;
    }
    const labelTap = this.isLabelTap(node, event);
    this.closeSearchResults();
    if (labelTap) this.openLabelEditor(node);
  }

  isLabelTap(node, event) {
    if (!event || !event.renderedPosition) return false;
    const body = node.renderedBoundingBox({ includeLabels: false, includeOverlays: false });
    return event.renderedPosition.y > body.y2 - 2;
  }

  openLabelEditor(node) {
    if (!node || this.connectStage || !this.dom.stage) return;
    if (this.labelEditor) this.closeLabelEditor(true);
    const input = document.createElement("input");
    input.type = "text";
    input.className = "inline-label-editor";
    input.maxLength = 300;
    input.value = node.data("label") || "";
    input.placeholder = t("inspector.labelPlaceholder");
    input.setAttribute("aria-label", t("inspector.label"));
    input.autocomplete = "off";
    input.spellcheck = false;
    this.dom.stage.append(input);
    node.addClass("label-editing");
    const abort = new AbortController();
    const reposition = () => this.positionLabelEditor();
    const state = {
      node,
      input,
      original: input.value,
      reposition,
      abort
    };
    this.labelEditor = state;
    this.cy.on("viewport", reposition);
    this.cy.on("position", "node", reposition);
    window.addEventListener("resize", reposition, { signal: abort.signal });
    input.addEventListener(
      "input",
      () => {
        reposition();
      },
      { signal: abort.signal }
    );
    input.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.stopPropagation();
          this.closeLabelEditor(true);
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          this.closeLabelEditor(false);
        }
      },
      { signal: abort.signal }
    );
    input.addEventListener(
      "blur",
      () => {
        if (this.labelEditor?.input === input) this.closeLabelEditor(true);
      },
      { signal: abort.signal }
    );
    this.positionLabelEditor();
    requestAnimationFrame(() => {
      if (this.labelEditor?.input !== input) return;
      input.focus();
      input.select();
    });
  }

  positionLabelEditor() {
    const state = this.labelEditor;
    if (!state || !this.dom.stage) return;
    if (!state.node.inside() || state.node.removed()) {
      this.closeLabelEditor(false);
      return;
    }
    const size = this.dom.stage.getBoundingClientRect();
    const position = state.node.renderedPosition();
    const width = Math.min(320, Math.max(140, state.input.value.length * 7.2 + 30));
    const left = Math.max(width / 2 + 8, Math.min(size.width - width / 2 - 8, position.x));
    const top = Math.min(size.height - 36, position.y + state.node.renderedHeight() / 2 + 9);
    state.input.style.width = `${Math.round(width)}px`;
    state.input.style.left = `${Math.round(left)}px`;
    state.input.style.top = `${Math.round(top)}px`;
  }

  closeLabelEditor(commit = true) {
    const state = this.labelEditor;
    if (!state) return;
    this.labelEditor = null;
    this.cy?.off("viewport", state.reposition);
    this.cy?.off("position", "node", state.reposition);
    state.abort.abort();
    state.node.removeClass("label-editing");
    state.input.remove();
    if (!commit || state.node.removed()) return;
    const value = state.input.value.trim().slice(0, 300);
    if (!value || value === state.original) return;
    state.node.data("label", value);
    state.node.data("autoLabel", false);
    this.markDirty();
    const selected = this.selectedNode();
    const inspectorInput = this.dom.inspector.querySelector("#node-label");
    if (selected?.id() === state.node.id() && inspectorInput) inspectorInput.value = value;
  }

  setConnectMode(enabled) {
    if (enabled) {
      if (this.connectStage) return;
      this.connectStage = "source";
      this.connectSource = null;
      this.setActiveTool("connect");
      this.dom.canvas.classList.add("is-connecting");
      this.updateConnectHint();
      this.closeSearchResults();
      return;
    }
    if (this.connectStage) {
      this.exitConnectMode();
      return;
    }
    this.setActiveTool("select");
  }

  toggleConnectMode() {
    this.setConnectMode(!this.connectStage);
  }

  updateConnectHint() {
    if (!this.connectStage) {
      this.dom.hint.hidden = true;
      return;
    }
    this.dom.hint.hidden = false;
    this.dom.hint.innerHTML = `${icon("git-branch")}<span>${
      this.connectStage === "source" ? t("graph.sourceSelect") : t("graph.targetSelect")
    }</span><button type="button" class="text-button">${escapeHtml(t("common.cancel"))}</button>`;
    this.dom.hint.querySelector("button").addEventListener("click", () => this.exitConnectMode(), { once: true });
  }

  exitConnectMode() {
    this.connectStage = null;
    this.connectSource?.removeClass("connect-source");
    this.connectSource = null;
    this.dom.canvas.classList.remove("is-connecting");
    this.dom.hint.hidden = true;
    this.setActiveTool("select");
  }

  handleBackgroundTap() {
    if (this.connectStage) {
      this.exitConnectMode();
      return;
    }
    this.cy.elements().unselect();
    this.closeSearchResults();
  }

  openRelationDialog(source, target) {
    let created = false;
    const relationOptions = RELATIONS.map(
      (relation) => `<option value="${escapeHtml(t(`relation.${relation}`))}"></option>`
    ).join("");
    const body = document.createElement("div");
    body.className = "form-stack";
    body.innerHTML = `
      <p class="relation-endpoints">
        <span>${escapeHtml(source.data("label"))}</span>
        ${icon("arrow-left-right")}
        <span>${escapeHtml(target.data("label"))}</span>
      </p>
      <label class="field">
        <span>${escapeHtml(t("graph.relation"))}</span>
        <input id="relation-input" class="input" list="relation-options" maxlength="120"
               value="${escapeHtml(t("graph.newRelation"))}" autocomplete="off">
        <datalist id="relation-options">${relationOptions}</datalist>
      </label>
      <p class="form-error" id="relation-error" hidden></p>`;
    const modal = openModal({
      title: t("graph.edgeCreateTitle"),
      subtitle: t("graph.edgeCreateSubtitle"),
      body,
      actions: [
        { label: t("common.cancel"), kind: "outline" },
        {
          label: t("common.create"),
          kind: "primary",
          onClick: ({ close }) => {
            const input = modal.layer.querySelector("#relation-input");
            const label = input.value.trim();
            const errorNode = modal.layer.querySelector("#relation-error");
            if (!label) {
              errorNode.hidden = false;
              errorNode.textContent = t("graph.edgeLabelRequired");
              input.focus();
              return;
            }
            this.createEdge(source.id(), target.id(), label);
            created = true;
            close();
          }
        }
      ],
      onMount: ({ layer }) => {
        layer.querySelector("#relation-input")?.select();
      },
      onClose: () => {
        if (!created) showToast(t("graph.connectCancel"));
      }
    });
    body.querySelector("#relation-input")?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        modal.layer.querySelector(".modal-actions .button.primary")?.click();
      }
    });
  }

  createEdge(sourceId, targetId, label) {
    const source = this.cy.getElementById(sourceId);
    const target = this.cy.getElementById(targetId);
    if (!source.length || !target.length) return;
    const edge = this.cy.add({
      group: "edges",
      data: { id: uid(), source: sourceId, target: targetId, label, notes: "" }
    });
    this.cy.elements().unselect();
    edge.select();
    this.markDirty();
    this.updateCounts();
    showToast(t("graph.edgeCreated"), { kind: "success" });
  }

  async deleteSelection() {
    const nodes = this.cy.$("node:selected");
    const edges = this.cy.$("edge:selected");
    if (!nodes.length && !edges.length) return;
    if (nodes.length || edges.length) {
      const confirmed = await confirmDialog({
        title: t(nodes.length ? "graph.deleteNodeTitle" : "graph.deleteEdgeTitle"),
        message: t(nodes.length ? "graph.deleteNodeBody" : "graph.deleteEdgeBody"),
        confirmLabel: t("graph.deleteSelection"),
        danger: true
      });
      if (!confirmed) return;
    }
    this.cy.elements(":selected").remove();
    this.markDirty();
    this.updateCounts();
    this.closeInspector();
  }

  requestDeleteNode() {
    const node = this.selectedNode();
    if (!node) return;
    confirmDialog({
      title: t("graph.deleteNodeTitle"),
      message: t("graph.deleteNodeBody"),
      confirmLabel: t("common.delete"),
      danger: true
    }).then((confirmed) => {
      if (!confirmed) return;
      node.remove();
      this.markDirty();
      this.updateCounts();
      this.closeInspector();
      showToast(t("graph.nodeDeleted"));
    });
  }

  requestDeleteEdge() {
    const edge = this.selectedEdge();
    if (!edge) return;
    confirmDialog({
      title: t("graph.deleteEdgeTitle"),
      message: t("graph.deleteEdgeBody"),
      confirmLabel: t("common.delete"),
      danger: true
    }).then((confirmed) => {
      if (!confirmed) return;
      edge.remove();
      this.markDirty();
      this.updateCounts();
      this.closeInspector();
      showToast(t("graph.edgeDeleted"));
    });
  }

  selectedNode() {
    const selected = this.cy.$("node:selected");
    return selected.length === 1 ? selected[0] : null;
  }

  selectedEdge() {
    const selected = this.cy.$("edge:selected");
    return selected.length === 1 ? selected[0] : null;
  }

  onSelectionChange() {
    const node = this.selectedNode();
    const edge = this.selectedEdge();
    const count = this.cy.$(":selected").length;
    if (this.dom.deleteSelection) this.dom.deleteSelection.disabled = count === 0;
    if (node) this.openInspector(node);
    else if (edge) this.openEdgeInspector(edge);
    else this.closeInspector();
  }

  openInspector(node) {
    this.inspectorOpen = true;
    this.dom.inspector.hidden = false;
    this.dom.inspector.innerHTML = renderNodeInspector({
      id: node.id(),
      type: node.data("type"),
      label: node.data("label"),
      properties: node.data("properties") || {},
      notes: node.data("notes") || "",
      tags: node.data("tags") || [],
      sources: node.data("sources") || []
    });
    applyTranslations(this.dom.inspector);
  }

  openEdgeInspector(edge) {
    const source = this.cy.getElementById(edge.data("source"));
    const target = this.cy.getElementById(edge.data("target"));
    this.inspectorOpen = true;
    this.dom.inspector.hidden = false;
    this.dom.inspector.innerHTML = renderEdgeInspector(
      { id: edge.id(), label: edge.data("label"), notes: edge.data("notes") || "" },
      source.length ? source.data() : null,
      target.length ? target.data() : null
    );
    applyTranslations(this.dom.inspector);
  }

  closeInspector() {
    this.inspectorOpen = false;
    this.dom.inspector.hidden = true;
    this.dom.inspector.innerHTML = "";
  }

  bindInspector() {
    const signal = this.abort.signal;
    this.root.addEventListener("input", (event) => this.onInspectorInput(event), { signal });
    this.root.addEventListener("change", (event) => this.onInspectorChange(event), { signal });
  }

  onInspectorInput(event) {
    const target = event.target;
    const node = this.selectedNode();
    const edge = this.selectedEdge();
    if (target.dataset.nodeProp !== undefined && node) {
      const properties = { ...(node.data("properties") || {}) };
      properties[target.dataset.nodeProp] = target.value;
      node.data("properties", properties);
      this.markDirty();
      return;
    }
    if (target.dataset.customPart && node) {
      const rows = [...(node.data("properties")?.custom || [])];
      const index = Number(target.dataset.customIndex);
      if (rows[index]) {
        rows[index] = { ...rows[index], [target.dataset.customPart]: target.value };
        const properties = { ...(node.data("properties") || {}), custom: rows };
        node.data("properties", properties);
        this.markDirty();
      }
      return;
    }
    if (!node && !edge) return;
    if (target.id === "node-label" && node) {
      node.data("label", target.value);
      node.data("autoLabel", false);
      this.markDirty();
    } else if (target.id === "node-notes" && node) {
      node.data("notes", target.value);
      this.markDirty();
    } else if (target.id === "node-tags" && node) {
      node.data(
        "tags",
        target.value
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      );
      this.markDirty();
    } else if (target.id === "node-sources" && node) {
      node.data(
        "sources",
        target.value
          .split("\n")
          .map((item) => item.trim())
          .filter(Boolean)
      );
      this.markDirty();
    } else if (target.id === "edge-label" && edge) {
      edge.data("label", target.value);
      this.markDirty();
    } else if (target.id === "edge-notes" && edge) {
      edge.data("notes", target.value);
      this.markDirty();
    }
  }

  onInspectorChange(event) {
    const target = event.target;
    if (target.id === "node-type-select") {
      const node = this.selectedNode();
      if (!node) return;
      const type = NODE_TYPES[target.value] ? target.value : "custom";
      node.data("type", type);
      const config = nodeType(type);
      node.data("color", NODE_COLORS[config.color] || NODE_COLORS.slate);
      node.data("icon", nodeIconImage(type));
      if (node.data("autoLabel")) node.data("label", t(typeLabel(type)));
      this.markDirty();
      this.openInspector(node);
    }
  }

  currentProperties() {
    const node = this.selectedNode();
    if (!node) return null;
    return { node, properties: { ...(node.data("properties") || {}) } };
  }

  addCustomField() {
    const current = this.currentProperties();
    if (!current) return;
    const rows = Array.isArray(current.properties.custom) ? [...current.properties.custom] : [];
    rows.push({ key: "", value: "" });
    current.properties.custom = rows;
    current.node.data("properties", current.properties);
    this.markDirty();
    this.openInspector(current.node);
    const inputs = this.dom.inspector.querySelectorAll('[data-custom-part="key"]');
    inputs[inputs.length - 1]?.focus();
  }

  removeCustomField(index) {
    const current = this.currentProperties();
    if (!current || !Number.isInteger(index)) return;
    const rows = Array.isArray(current.properties.custom) ? [...current.properties.custom] : [];
    rows.splice(index, 1);
    current.properties.custom = rows;
    current.node.data("properties", current.properties);
    this.markDirty();
    this.openInspector(current.node);
  }

  pickImage() {
    const node = this.selectedNode();
    if (!node) return;
    const input = document.createElement("input");
    input.type = "file";
    input.id = "node-photo-input";
    input.accept = IMAGE_TYPES.join(",");
    input.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;";
    input.setAttribute("aria-hidden", "true");
    input.addEventListener("change", async () => {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      if (!IMAGE_TYPES.includes(file.type)) {
        showToast(t("inspector.imageHint"), { kind: "error" });
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        showToast(t("inspector.imageTooLarge"), { kind: "error" });
        return;
      }
      try {
        const dataUrl = await readFileDataUrl(file);
        if (node.removed()) return;
        const properties = { ...(node.data("properties") || {}), image: dataUrl };
        node.data("properties", properties);
        this.markDirty();
        this.openInspector(node);
      } catch (error) {
        showToast(t("common.error"), { kind: "error" });
      }
    }, { once: true });
    input.addEventListener("cancel", () => input.remove(), { once: true });
    this.dom.stage.append(input);
    input.click();
  }

  removeImage() {
    const current = this.currentProperties();
    if (!current) return;
    delete current.properties.image;
    current.node.data("properties", current.properties);
    this.markDirty();
    this.openInspector(current.node);
  }

  pickPhotos() {
    const node = this.selectedNode();
    if (!node) return;
    const current = imageList(node.data("properties")?.images);
    if (current.length >= MAX_GALLERY_PHOTOS) {
      showToast(t("inspector.galleryFull"), { kind: "error" });
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.id = "node-gallery-input";
    input.accept = IMAGE_TYPES.join(",");
    input.multiple = true;
    input.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;";
    input.setAttribute("aria-hidden", "true");
    input.addEventListener("change", async () => {
      const files = Array.from(input.files || []);
      input.remove();
      if (!files.length) return;
      if (files.length > MAX_GALLERY_PHOTOS - current.length) {
        showToast(t("inspector.galleryFull"), { kind: "error" });
        return;
      }
      if (files.some((file) => !IMAGE_TYPES.includes(file.type))) {
        showToast(t("inspector.imageHint"), { kind: "error" });
        return;
      }
      if (files.some((file) => file.size > MAX_IMAGE_BYTES)) {
        showToast(t("inspector.imageTooLarge"), { kind: "error" });
        return;
      }
      try {
        const dataUrls = await Promise.all(files.map((file) => readFileDataUrl(file)));
        if (node.removed()) return;
        const images = [...current, ...dataUrls];
        const total = images.reduce((sum, source) => sum + source.length, 0);
        if (total > MAX_GALLERY_BYTES) {
          showToast(t("inspector.galleryTooLarge"), { kind: "error" });
          return;
        }
        const properties = { ...(node.data("properties") || {}), images };
        node.data("properties", properties);
        this.markDirty();
        this.openInspector(node);
        showToast(t("inspector.photosAdded"), { kind: "success" });
      } catch (error) {
        showToast(t("common.error"), { kind: "error" });
      }
    }, { once: true });
    input.addEventListener("cancel", () => input.remove(), { once: true });
    this.dom.stage.append(input);
    input.click();
  }

  removePhoto(index) {
    const current = this.currentProperties();
    if (!current || !Number.isInteger(index)) return;
    const images = imageList(current.properties.images);
    if (index < 0 || index >= images.length) return;
    images.splice(index, 1);
    if (images.length) current.properties.images = images;
    else delete current.properties.images;
    current.node.data("properties", current.properties);
    this.markDirty();
    this.openInspector(current.node);
  }

  viewPhoto(kind, startIndex = 0) {
    const node = this.selectedNode();
    if (!node) return;
    const properties = node.data("properties") || {};
    const images = kind === "gallery"
      ? imageList(properties.images)
      : [safeImage(properties.image)].filter(Boolean);
    if (!images.length) return;
    let index = Math.min(Math.max(startIndex, 0), images.length - 1);
    const title = node.data("label") || t("inspector.photoViewer");
    const modal = openModal({
      title,
      subtitle: t("inspector.photoViewer"),
      className: "photo-modal",
      body: `<div class="photo-viewer">
        <button type="button" class="photo-viewer-nav prev" data-photo-dir="-1"
                aria-label="${escapeHtml(t("inspector.previousPhoto"))}">${icon("chevron-left")}</button>
        <div class="photo-viewer-stage">
          <img class="photo-viewer-image" src="${images[index]}" alt="${escapeHtml(title)}" draggable="false">
        </div>
        <button type="button" class="photo-viewer-nav next" data-photo-dir="1"
                aria-label="${escapeHtml(t("inspector.nextPhoto"))}">${icon("chevron-right")}</button>
        <div class="photo-viewer-controls" role="group" aria-label="${escapeHtml(t("inspector.photoZoom"))}">
          <button type="button" class="photo-viewer-zoom" data-photo-zoom="out"
                  data-tooltip="inspector.zoomOut" data-i18n-aria="inspector.zoomOut"
                  aria-label="${escapeHtml(t("inspector.zoomOut"))}">${icon("zoom-out")}</button>
          <button type="button" class="photo-viewer-zoom-level" data-photo-zoom="reset"
                  data-tooltip="inspector.resetPhotoZoom" data-i18n-aria="inspector.resetPhotoZoom"
                  aria-label="${escapeHtml(t("inspector.resetPhotoZoom"))}">100%</button>
          <button type="button" class="photo-viewer-zoom" data-photo-zoom="in"
                  data-tooltip="inspector.zoomIn" data-i18n-aria="inspector.zoomIn"
                  aria-label="${escapeHtml(t("inspector.zoomIn"))}">${icon("zoom-in")}</button>
        </div>
        <span class="photo-viewer-count" aria-live="polite"></span>
      </div>`,
      actions: [{ label: t("common.close"), kind: "outline" }],
      onMount: ({ layer }) => {
        const image = layer.querySelector(".photo-viewer-image");
        const stage = layer.querySelector(".photo-viewer-stage");
        const count = layer.querySelector(".photo-viewer-count");
        const previous = layer.querySelector('[data-photo-dir="-1"]');
        const next = layer.querySelector('[data-photo-dir="1"]');
        const zoomOut = layer.querySelector('[data-photo-zoom="out"]');
        const zoomIn = layer.querySelector('[data-photo-zoom="in"]');
        const zoomReset = layer.querySelector('[data-photo-zoom="reset"]');
        const ZOOM_MIN = 1;
        const ZOOM_MAX = 6;
        const ZOOM_STEP = 1.3;
        const WHEEL_STEP = 1.12;
        let zoom = 1;
        let offsetX = 0;
        let offsetY = 0;
        let drag = null;

        const clampOffset = () => {
          const maxX = Math.max(0, (image.clientWidth * zoom - stage.clientWidth) / 2);
          const maxY = Math.max(0, (image.clientHeight * zoom - stage.clientHeight) / 2);
          offsetX = Math.min(maxX, Math.max(-maxX, offsetX));
          offsetY = Math.min(maxY, Math.max(-maxY, offsetY));
        };

        const applyZoom = () => {
          if (zoom <= ZOOM_MIN + 0.001) {
            zoom = ZOOM_MIN;
            offsetX = 0;
            offsetY = 0;
          }
          clampOffset();
          image.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0) scale(${zoom})`;
          const percent = Math.round(zoom * 100);
          zoomReset.textContent = `${percent}%`;
          zoomReset.title = `${t("inspector.resetPhotoZoom")} (${percent}%)`;
          zoomReset.setAttribute("aria-label", `${t("inspector.resetPhotoZoom")} (${percent}%)`);
          zoomOut.disabled = zoom <= ZOOM_MIN + 0.001;
          zoomIn.disabled = zoom >= ZOOM_MAX - 0.001;
          stage.classList.toggle("is-zoomed", zoom > ZOOM_MIN + 0.001);
        };

        const setZoom = (value, focal = null) => {
          const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));
          if (Math.abs(next - zoom) < 0.001) return;
          const ratio = next / zoom;
          if (focal) {
            offsetX = focal.x - (focal.x - offsetX) * ratio;
            offsetY = focal.y - (focal.y - offsetY) * ratio;
          } else {
            offsetX *= ratio;
            offsetY *= ratio;
          }
          zoom = next;
          applyZoom();
        };

        const resetZoom = () => {
          zoom = ZOOM_MIN;
          offsetX = 0;
          offsetY = 0;
          applyZoom();
        };

        const focalPoint = (event) => {
          const rect = stage.getBoundingClientRect();
          return {
            x: event.clientX - rect.left - rect.width / 2,
            y: event.clientY - rect.top - rect.height / 2
          };
        };

        const render = () => {
          image.src = images[index];
          count.textContent = images.length > 1 ? `${index + 1} / ${images.length}` : "";
          previous.hidden = images.length < 2;
          next.hidden = images.length < 2;
          resetZoom();
        };
        const step = (direction) => {
          if (images.length < 2) return;
          index = (index + direction + images.length) % images.length;
          render();
        };

        zoomIn.addEventListener("click", () => setZoom(zoom * ZOOM_STEP));
        zoomOut.addEventListener("click", () => setZoom(zoom / ZOOM_STEP));
        zoomReset.addEventListener("click", resetZoom);

        stage.addEventListener("wheel", (event) => {
          event.preventDefault();
          setZoom(zoom * (event.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP), focalPoint(event));
        }, { passive: false });

        stage.addEventListener("dblclick", (event) => {
          if (zoom > ZOOM_MIN + 0.001) resetZoom();
          else setZoom(2.5, focalPoint(event));
        });

        stage.addEventListener("pointerdown", (event) => {
          if (event.button !== 0 || zoom <= ZOOM_MIN + 0.001) return;
          drag = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            offsetX,
            offsetY
          };
          try {
            stage.setPointerCapture(event.pointerId);
          } catch (error) {}
          stage.classList.add("is-dragging");
        });

        stage.addEventListener("pointermove", (event) => {
          if (!drag || event.pointerId !== drag.id) return;
          offsetX = drag.offsetX + (event.clientX - drag.x);
          offsetY = drag.offsetY + (event.clientY - drag.y);
          applyZoom();
        });

        const endDrag = () => {
          if (!drag) return;
          if (stage.hasPointerCapture(drag.id)) stage.releasePointerCapture(drag.id);
          drag = null;
          stage.classList.remove("is-dragging");
        };
        stage.addEventListener("pointerup", endDrag);
        stage.addEventListener("pointercancel", endDrag);
        image.addEventListener("dragstart", (event) => event.preventDefault());

        previous.addEventListener("click", () => step(-1));
        next.addEventListener("click", () => step(1));
        layer.addEventListener("keydown", (event) => {
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            step(-1);
          } else if (event.key === "ArrowRight") {
            event.preventDefault();
            step(1);
          } else if (event.key === "+" || event.key === "=") {
            event.preventDefault();
            setZoom(zoom * ZOOM_STEP);
          } else if (event.key === "-" || event.key === "_") {
            event.preventDefault();
            setZoom(zoom / ZOOM_STEP);
          } else if (event.key === "0") {
            event.preventDefault();
            resetZoom();
          }
        });
        render();
      }
    });
    return modal;
  }

  bindSearch() {
    const signal = this.abort.signal;
    const input = this.dom.searchInput;
    input.addEventListener("input", debounce(() => this.runSearch(input.value), 120), { signal });
    input.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Enter") {
          const first = this.searchMatches[0];
          if (first) {
            event.preventDefault();
            this.revealSearchResult(first.id());
          }
        } else if (event.key === "ArrowDown") {
          const first = this.dom.searchResults.querySelector(".search-result");
          if (first) {
            event.preventDefault();
            first.focus();
          }
        }
      },
      { signal }
    );
    document.addEventListener(
      "click",
      (event) => {
        if (!this.dom.searchWrap.contains(event.target)) this.closeSearchResults();
      },
      { signal }
    );
  }

  nodeHaystack(node) {
    const properties = node.data("properties") || {};
    const values = Object.entries(properties)
      .filter(([key]) => key !== "image" && key !== "images")
      .flatMap(([, value]) =>
        Array.isArray(value) ? value.map((row) => (row && typeof row === "object" ? `${row.key} ${row.value}` : row)) : value
      )
      .filter((value) => typeof value === "string" || typeof value === "number");
    return [
      node.data("label"),
      t(typeLabel(node.data("type"))),
      node.data("notes"),
      ...(node.data("tags") || []),
      ...(node.data("sources") || []),
      ...values.map(String)
    ]
      .join(" ")
      .toLowerCase();
  }

  runSearch(value) {
    const query = String(value || "").trim().toLowerCase();
    this.cy.elements().removeClass("dimmed search-hit");
    this.searchMatches = [];
    this.dom.searchClear.hidden = !query;
    this.dom.searchInput.setAttribute("aria-expanded", "false");
    if (!query) {
      this.closeSearchResults();
      return;
    }
    const matches = this.cy.nodes().filter((node) => this.nodeHaystack(node).includes(query));
    this.searchMatches = matches;
    if (matches.length) {
      this.cy.elements().addClass("dimmed");
      matches.removeClass("dimmed").addClass("search-hit");
    }
    const total = matches.length;
    const rows = matches.slice(0, 8).map((node) => {
      return `<button type="button" class="search-result" role="option" data-action="search-result" data-node-id="${node.id()}">
        ${nodeBadge(node.data("type"), { size: "small" })}
        <span class="search-result-text">
          <strong>${escapeHtml(node.data("label"))}</strong>
          <small>${escapeHtml(t(typeLabel(node.data("type"))))}</small>
        </span>
      </button>`;
    });
    this.dom.searchResults.innerHTML = total
      ? rows.join("") +
        (total > 8
          ? `<p class="search-more">+${total - 8}</p>`
          : "")
      : `<p class="search-empty">${escapeHtml(t("graph.searchEmpty"))}</p>`;
    this.dom.searchResults.hidden = false;
    this.dom.searchInput.setAttribute("aria-expanded", "true");
  }

  revealSearchResult(nodeId) {
    if (!nodeId) return;
    const node = this.cy.getElementById(nodeId);
    if (!node.length) return;
    this.cy.elements().unselect();
    node.select();
    this.cy.animate({ center: { eles: node }, zoom: Math.max(this.cy.zoom(), 1.1) }, { duration: 220 });
    this.closeSearchResults();
    this.openInspector(node);
  }

  closeSearchResults() {
    this.dom.searchResults.hidden = true;
    this.dom.searchInput.setAttribute("aria-expanded", "false");
  }

  clearSearch() {
    this.dom.searchInput.value = "";
    this.dom.searchClear.hidden = true;
    this.cy.elements().removeClass("dimmed search-hit");
    this.searchMatches = [];
    this.closeSearchResults();
    this.dom.searchInput.blur();
  }

  bindKeyboard() {
    document.addEventListener(
      "keydown",
      (event) => {
        const active = document.activeElement;
        const typing = active && ["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName);
        const meta = event.ctrlKey || event.metaKey;
        if (meta && event.key.toLowerCase() === "s") {
          event.preventDefault();
          if (!this.incognito) this.save();
          return;
        }
        if (meta && event.key.toLowerCase() === "f") {
          event.preventDefault();
          this.dom.searchInput.focus();
          this.dom.searchInput.select();
          return;
        }
        if (event.key === "Escape") {
          if (this.dom.layoutMenu && !this.dom.layoutMenu.hidden) {
            this.closeLayoutMenu();
          } else if (this.connectStage) {
            this.exitConnectMode();
          } else if (!this.dom.searchResults.hidden) {
            this.clearSearch();
          } else if (this.inspectorOpen) {
            this.closeInspector();
            this.cy.elements().unselect();
          }
          return;
        }
        if (typing) return;
        if (!meta && !event.altKey && !document.querySelector(".modal-layer")) {
          const key = event.key.toLowerCase();
          const shortcuts = getShortcuts();
          if (key === shortcuts.select) {
            event.preventDefault();
            this.setConnectMode(false);
            return;
          }
          if (key === shortcuts.connect) {
            event.preventDefault();
            this.setConnectMode(true);
            return;
          }
        }
        if (event.key === "Delete" || event.key === "Backspace") {
          if (this.cy.$(":selected").length) {
            event.preventDefault();
            this.deleteSelection();
          }
        }
      },
      { signal: this.abort.signal }
    );
  }

  async exportCase() {
    const payload = this.toPayload();
    const filename = `${slugify(payload.title || "octosint-case")}.json`;
    const exportPayload = {
      format: "octosint.case",
      version: 1,
      exportedAt: new Date().toISOString(),
      case: {
        id: this.case.id,
        title: payload.title,
        description: payload.description
      },
      nodes: payload.nodes,
      edges: payload.edges
    };
    if (this.incognito) {
      downloadJSON(exportPayload, filename);
      showToast(t("graph.exportedBrowser"), { kind: "success", detail: filename, duration: 7000 });
      return;
    }
    try {
      const exported = await api.exportCase(this.case.id, exportPayload);
      showToast(t("graph.exported"), { kind: "success", detail: exported.path, duration: 8000 });
    } catch (error) {
      showToast(errorLabel(error), { kind: "error" });
    }
  }

  importFile() {
    if (this.dirty) {
      confirmDialog({
        title: t("graph.import"),
        message: t("graph.confirmImport"),
        confirmLabel: t("common.confirm")
      }).then((confirmed) => {
        if (confirmed) this.pickImportFile();
      });
    } else {
      this.pickImportFile();
    }
  }

  pickImportFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.addEventListener("change", async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      try {
        const text = await readFileText(file);
        const payload = JSON.parse(text);
        this.applyImportedData(payload);
      } catch (error) {
        showToast(t("graph.importFailed"), { kind: "error" });
      }
    });
    input.click();
  }

  applyImportedData(payload) {
    if (!payload || typeof payload !== "object") throw new Error("invalid");
    const rawNodes = Array.isArray(payload.nodes) ? payload.nodes : payload.case?.nodes;
    const rawEdges = Array.isArray(payload.edges) ? payload.edges : payload.case?.edges;
    if (!Array.isArray(rawNodes)) throw new Error("invalid");
    const idMap = new Map();
    const nodes = [];
    rawNodes.slice(0, 5000).forEach((raw, index) => {
      if (!raw || typeof raw !== "object") return;
      const oldId = raw.id !== undefined && raw.id !== null ? String(raw.id) : `node-${index}`;
      if (idMap.has(oldId)) return;
      const id = uid();
      idMap.set(oldId, id);
      const type = NODE_TYPES[raw.type] ? raw.type : "custom";
      const config = nodeType(type);
      const x = Number(raw.x);
      const y = Number(raw.y);
      nodes.push({
        group: "nodes",
        data: {
          id,
          label: String(raw.label || t(typeLabel(type))).slice(0, 300),
          type,
          properties: raw.properties && typeof raw.properties === "object" ? raw.properties : {},
          notes: typeof raw.notes === "string" ? raw.notes : "",
          tags: Array.isArray(raw.tags) ? raw.tags.filter((tag) => typeof tag === "string") : [],
          sources: Array.isArray(raw.sources) ? raw.sources.filter((source) => typeof source === "string") : [],
          color: NODE_COLORS[config.color] || NODE_COLORS.slate,
          icon: nodeIconImage(type)
        },
        position: {
          x: Number.isFinite(x) ? x : (index % 6) * 120,
          y: Number.isFinite(y) ? y : Math.floor(index / 6) * 120
        }
      });
    });
    const edges = [];
    (Array.isArray(rawEdges) ? rawEdges : []).slice(0, 20000).forEach((raw) => {
      if (!raw || typeof raw !== "object") return;
      const source = idMap.get(String(raw.source));
      const target = idMap.get(String(raw.target));
      if (!source || !target) return;
      edges.push({
        group: "edges",
        data: {
          id: uid(),
          source,
          target,
          label: String(raw.label || t("graph.newRelation")).slice(0, 120),
          notes: typeof raw.notes === "string" ? raw.notes : ""
        }
      });
    });
    if (!nodes.length) throw new Error("empty");
    this.exitConnectMode();
    this.closeInspector();
    this.cy.elements().remove();
    this.cy.add([...nodes, ...edges]);
    this.markDirty();
    this.updateCounts();
    this.fit();
    showToast(t("graph.imported"), { kind: "success" });
  }

  destroy() {
    this.closeLabelEditor(false);
    this.abort.abort();
    if (this.cy) {
      this.cy.destroy();
      this.cy = null;
    }
  }
}
