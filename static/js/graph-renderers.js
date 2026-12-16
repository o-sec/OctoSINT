import {
  EXTRA_GROUPS,
  QUICK_TYPES,
  NODE_TYPES,
  RELATIONS,
  fieldIsLtr,
  nodeType,
  typeLabel
} from "./config.js?v=20261218";
import { t } from "./i18n.js?v=20261218";
import { escapeHtml, icon, nodeBadge } from "./ui.js?v=20261218";

function safeImage(value) {
  const source = String(value || "");
  return /^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(source) ? source : "";
}

function imageList(value) {
  return Array.isArray(value) ? value.map(safeImage).filter(Boolean) : [];
}

function nodeTypeOptions(selected) {
  const quick = QUICK_TYPES.map(
    (type) => `<option value="${type}" ${selected === type ? "selected" : ""}>${escapeHtml(t(typeLabel(type)))}</option>`
  ).join("");
  const groups = EXTRA_GROUPS.map((group) => {
    const options = group.types
      .map(
        (type) =>
          `<option value="${type}" ${selected === type ? "selected" : ""}>${escapeHtml(t(typeLabel(type)))}</option>`
      )
      .join("");
    return `<optgroup label="${escapeHtml(t(`group.${group.key}`))}">${options}</optgroup>`;
  }).join("");
  return `<optgroup label="${escapeHtml(t("graph.quickAccess"))}">${quick}</optgroup>${groups}`;
}

export function renderGraphScreen(caseInfo, incognito) {
  const backButton = incognito
    ? ""
    : `<button type="button" class="icon-button" data-action="back" data-tooltip="graph.back"
         data-i18n-aria="graph.back" aria-label="Back">${icon("arrow-left", "directional")}</button>`;
  const saveButton = incognito
    ? ""
    : `<button type="button" class="button primary compact" id="graph-save" data-action="save">
         <span id="save-label" data-i18n="graph.save">Save</span>
       </button>`;
  const incognitoStrip = incognito
    ? `<div class="incognito-strip" id="incognito-strip">
         ${icon("shield")}
         <span data-i18n="graph.incognitoBanner">Nothing on this board is stored.</span>
         <span class="incognito-strip-note" data-i18n="graph.incognitoNote">This session lives in memory only.</span>
       </div>`
    : "";
  return `
    <div class="graph-screen">
      <header class="topbar graph-topbar">
        <div class="case-heading-block">
          ${backButton}
          <div class="case-heading">
            <p class="eyebrow" data-i18n="graph.eyebrow">Investigation</p>
            <div class="case-title-line">
              <h1 class="case-title" id="case-title"></h1>
              ${incognito ? `<span class="badge incognito-badge">${icon("shield")}<span data-i18n="common.incognito">Incognito</span></span>` : ""}
            </div>
          </div>
        </div>
        <div class="graph-search" id="graph-search-wrap">
          ${icon("search", "search-icon")}
          <input id="graph-search-input" type="text" autocomplete="off" spellcheck="false"
                 role="combobox" aria-expanded="false" aria-controls="graph-search-results"
                 data-i18n-placeholder="graph.searchPlaceholder" placeholder="Search the graph">
          <button type="button" class="search-clear" id="graph-search-clear" data-action="search-clear"
                  data-tooltip="common.dismiss" data-i18n-aria="common.dismiss" aria-label="Clear" hidden>
            ${icon("x")}
          </button>
          <div class="search-results" id="graph-search-results" role="listbox" hidden></div>
        </div>
        <div class="graph-top-actions">
          <span class="save-status" id="save-status" aria-live="polite"></span>
          <button type="button" class="icon-button" data-action="import" data-tooltip="graph.import"
                  data-i18n-aria="graph.import" aria-label="Import">
            ${icon("download")}
          </button>
          <button type="button" class="icon-button" data-action="export" data-tooltip="graph.export"
                  data-i18n-aria="graph.export" aria-label="Export">
            ${icon("upload")}
          </button>
          ${saveButton}
        </div>
      </header>
      ${incognitoStrip}
      <div class="graph-body">
        <div class="graph-stage" id="graph-stage">
          <div class="canvas-toolbar" role="toolbar" aria-label="Graph tools">
            <div class="tool-group">
              <button type="button" class="tool-button is-active" data-action="select-tool" data-tooltip="graph.select"
                      data-i18n-aria="graph.select" aria-label="Select">
                ${icon("mouse-pointer-2")}
              </button>
              <button type="button" class="tool-button" data-action="connect-tool" data-tooltip="graph.connect"
                      data-i18n-aria="graph.connect" aria-label="Connect">
                ${icon("git-branch")}
              </button>
              <button type="button" class="tool-button" id="delete-selection" data-action="delete-selection"
                      data-tooltip="graph.deleteSelection" data-i18n-aria="graph.deleteSelection" aria-label="Delete" disabled>
                ${icon("trash-2")}
              </button>
            </div>
            <span class="tool-separator"></span>
            <div class="layout-picker" data-tooltip="graph.layout" data-i18n-title="graph.layout">
              ${icon("workflow")}
              <button type="button" class="layout-trigger" id="layout-toggle" data-action="toggle-layout"
                      aria-haspopup="listbox" aria-expanded="false" aria-label="${escapeHtml(t("graph.layout"))}">
                <span data-i18n="graph.layout">Layout</span>
                ${icon("chevron-down", "layout-chevron")}
              </button>
              <div class="layout-menu" id="layout-menu" role="listbox" hidden>
                <button type="button" role="option" data-action="layout" data-layout="cose" data-i18n="graph.layoutForce">Force directed</button>
                <button type="button" role="option" data-action="layout" data-layout="grid" data-i18n="graph.layoutGrid">Grid</button>
                <button type="button" role="option" data-action="layout" data-layout="circle" data-i18n="graph.layoutCircle">Circle</button>
                <button type="button" role="option" data-action="layout" data-layout="concentric" data-i18n="graph.layoutConcentric">Concentric</button>
                <button type="button" role="option" data-action="layout" data-layout="breadthfirst" data-i18n="graph.layoutTree">Hierarchy</button>
              </div>
            </div>
            <button type="button" class="tool-button" data-action="fit" data-tooltip="graph.fit"
                    data-i18n-aria="graph.fit" aria-label="Fit">
              ${icon("maximize")}
            </button>
            <button type="button" class="tool-button panel-toggle" id="panel-toggle" data-action="toggle-panel"
                    data-tooltip="nav.closePanel" data-i18n-aria="nav.closePanel" aria-label="Close panel">
              ${icon("panel-left-close", "directional")}
            </button>
          </div>
          <div class="graph-canvas" id="graph-canvas"></div>
          <div class="graph-empty" id="graph-empty">
            <span class="graph-empty-icon">${icon("network")}</span>
            <p data-i18n="graph.emptyHint">Drag a node type onto the board to start.</p>
          </div>
          <div class="connect-hint" id="connect-hint" hidden></div>
          <div class="zoom-controls">
            <button type="button" class="tool-button" data-action="zoom-in" data-tooltip="graph.zoomIn"
                    data-i18n-aria="graph.zoomIn" aria-label="Zoom in">${icon("plus")}</button>
            <button type="button" class="tool-button" data-action="zoom-out" data-tooltip="graph.zoomOut"
                    data-i18n-aria="graph.zoomOut" aria-label="Zoom out">${icon("minus")}</button>
            <button type="button" class="tool-button" data-action="fit" data-tooltip="graph.fit"
                    data-i18n-aria="graph.fit" aria-label="Fit">${icon("maximize")}</button>
          </div>
        </div>
        <aside class="graph-inspector" id="graph-inspector" hidden aria-label="Inspector"></aside>
      </div>
    </div>`;
}

function paletteTile(type) {
  return `<button type="button" class="node-tile" draggable="true" data-node-type="${type}">
    ${nodeBadge(type, { size: "small" })}
    <span class="node-tile-label" data-i18n="${typeLabel(type)}">${escapeHtml(t(typeLabel(type)))}</span>
  </button>`;
}

export function renderPalette() {
  const quick = QUICK_TYPES.map(paletteTile).join("");
  const groups = EXTRA_GROUPS.map(
    (group) => `<div class="palette-group">
      <h4 data-i18n="group.${group.key}">${escapeHtml(t(`group.${group.key}`))}</h4>
      <div class="node-grid">${group.types.map(paletteTile).join("")}</div>
    </div>`
  ).join("");
  return `<div class="palette">
    <p class="palette-hint" data-i18n="graph.dragHint">Drag onto the board, or click to add.</p>
    <section class="palette-section">
      <h3 data-i18n="graph.quickAccess">Quick access</h3>
      <div class="node-grid">${quick}</div>
    </section>
    <details class="more-types">
      <summary>
        <span data-i18n="graph.moreTypes">More node types</span>
        ${icon("chevron-down", "more-chevron")}
      </summary>
      <div class="more-body">${groups}</div>
    </details>
  </div>`;
}

function photoBlock(value) {
  const source = safeImage(value);
  const preview = source
    ? `<div class="photo-preview">
        <img src="${source}" alt="">
        <button type="button" class="photo-expand" data-action="view-photo" data-photo-kind="single"
                data-tooltip="inspector.viewPhoto" data-i18n-aria="inspector.viewPhoto" aria-label="View photo">
          ${icon("maximize")}
        </button>
      </div>`
    : `<div class="photo-empty">${icon("image")}<span data-i18n="inspector.uploadImage">Upload photo</span></div>`;
  return `<div class="photo-field">
    ${preview}
    <div class="photo-actions">
      <button type="button" class="button outline small" data-action="upload-image">
        ${icon("upload")}<span data-i18n="${source ? "inspector.replaceImage" : "inspector.uploadImage"}">Upload photo</span>
      </button>
      ${source ? `<button type="button" class="button ghost small danger-text" data-action="remove-image">
        ${icon("trash-2")}<span data-i18n="inspector.removeImage">Remove photo</span></button>` : ""}
    </div>
    <p class="field-hint" data-i18n="inspector.imageHint">PNG, JPG, WebP or GIF, up to 8 MB.</p>
  </div>`;
}

function photoGalleryBlock(value) {
  const images = imageList(value);
  const tiles = images
    .map(
      (source, index) => `<figure class="photo-thumb">
        <button type="button" class="photo-thumb-open" data-action="view-photo" data-photo-kind="gallery"
                data-photo-index="${index}" data-i18n-aria="inspector.viewPhoto" aria-label="View photo">
          <img src="${source}" alt="">
        </button>
        <button type="button" class="photo-expand" data-action="view-photo" data-photo-kind="gallery"
                data-photo-index="${index}" data-tooltip="inspector.viewPhoto"
                data-i18n-aria="inspector.viewPhoto" aria-label="View photo">
          ${icon("maximize")}
        </button>
        <button type="button" class="photo-remove" data-action="remove-photo" data-photo-index="${index}"
                data-tooltip="inspector.removePhoto" data-i18n-aria="inspector.removePhoto" aria-label="Remove photo">
          ${icon("x")}
        </button>
      </figure>`
    )
    .join("");
  return `<div class="photo-field photo-gallery">
    <div class="photo-grid">
      ${tiles}
      <button type="button" class="photo-add" data-action="add-photos">
        ${icon("plus")}<span data-i18n="inspector.addPhotos">Add photos</span>
      </button>
    </div>
    <p class="field-hint" data-i18n="inspector.photosHint">Up to 12 photos, 8 MB each.</p>
  </div>`;
}

function fieldControl(node, key) {
  const value = node.properties[key] ?? "";
  const label = escapeHtml(t(`field.${key}`));
  const ltr = fieldIsLtr(node.type, key) ? ' dir="ltr" class="input ltr"' : ' class="input"';
  return `<label class="field">
    <span>${label}</span>
    <input data-node-prop="${key}"${ltr} value="${escapeHtml(value)}">
  </label>`;
}

function customFieldRows(node) {
  const rows = Array.isArray(node.properties.custom) ? node.properties.custom : [];
  const markup = rows
    .map(
      (row, index) => `<div class="custom-field-row">
        <input data-custom-index="${index}" data-custom-part="key" value="${escapeHtml(row?.key || "")}"
               placeholder="${escapeHtml(t("inspector.fieldKey"))}" aria-label="${escapeHtml(t("inspector.fieldKey"))}">
        <input data-custom-index="${index}" data-custom-part="value" value="${escapeHtml(row?.value || "")}"
               placeholder="${escapeHtml(t("inspector.fieldValue"))}" aria-label="${escapeHtml(t("inspector.fieldValue"))}">
        <button type="button" class="icon-button small" data-action="remove-custom-field" data-index="${index}"
                data-tooltip="inspector.removeField" data-i18n-aria="inspector.removeField" aria-label="Remove field">
          ${icon("x")}
        </button>
      </div>`
    )
    .join("");
  return `<section class="inspector-section">
    <div class="section-heading-row">
      <h3 data-i18n="inspector.customFields">Custom fields</h3>
      <button type="button" class="text-button" data-action="add-custom-field">
        ${icon("plus")}<span data-i18n="inspector.addField">Add field</span>
      </button>
    </div>
    <div class="custom-fields">${markup}</div>
  </section>`;
}

export function renderNodeInspector(node) {
  const config = nodeType(node.type);
  const propertiesFields = config.fields
    .filter((key) => key !== "image" && key !== "images")
    .map((key) => fieldControl(node, key))
    .join("");
  const photo = config.fields.includes("image") ? photoBlock(node.properties.image) : "";
  const gallery = config.fields.includes("images") ? photoGalleryBlock(node.properties.images) : "";
  return `<div class="inspector-content">
    <header class="inspector-head">
      ${nodeBadge(node.type)}
      <div class="inspector-title">
        <p class="eyebrow" data-i18n="inspector.node">Node details</p>
        <h2>${escapeHtml(t(typeLabel(node.type)))}</h2>
      </div>
      <button type="button" class="icon-button" data-action="close-inspector"
              data-tooltip="common.close" data-i18n-aria="common.close" aria-label="Close">${icon("x")}</button>
    </header>
    <div class="inspector-scroll">
      <label class="field">
        <span data-i18n="inspector.type">Type</span>
        <select id="node-type-select" class="select">${nodeTypeOptions(node.type)}</select>
      </label>
      <label class="field">
        <span data-i18n="inspector.label">Label</span>
        <input id="node-label" class="input" value="${escapeHtml(node.label)}"
               placeholder="${escapeHtml(t("inspector.labelPlaceholder"))}" maxlength="300">
      </label>
      <section class="inspector-section">
        <h3 data-i18n="inspector.node">Details</h3>
        ${propertiesFields || `<p class="muted small">${escapeHtml(t("common.none"))}</p>`}
        ${photo}
        ${gallery}
      </section>
      <label class="field">
        <span data-i18n="inspector.notes">Notes</span>
        <textarea id="node-notes" class="textarea" rows="4"
                  placeholder="${escapeHtml(t("inspector.notesPlaceholder"))}">${escapeHtml(node.notes)}</textarea>
      </label>
      <label class="field">
        <span data-i18n="inspector.tags">Tags</span>
        <input id="node-tags" class="input" value="${escapeHtml((node.tags || []).join(", "))}"
               placeholder="${escapeHtml(t("inspector.tagsPlaceholder"))}">
        <span class="field-hint" data-i18n="inspector.tagsHint">Comma-separated</span>
      </label>
      <label class="field">
        <span data-i18n="inspector.sources">Sources</span>
        <textarea id="node-sources" class="textarea" rows="3" dir="ltr"
                  placeholder="${escapeHtml(t("inspector.sourcesPlaceholder"))}">${escapeHtml((node.sources || []).join("\n"))}</textarea>
        <span class="field-hint" data-i18n="inspector.sourcesHint">One URL per line</span>
      </label>
      ${customFieldRows(node)}
      <p class="inspector-note" data-i18n="inspector.unsavedNote">Edits are kept locally until you save.</p>
    </div>
    <footer class="inspector-footer">
      <button type="button" class="button outline danger-text" data-action="delete-node">
        ${icon("trash-2")}<span data-i18n="inspector.deleteNode">Delete node</span>
      </button>
    </footer>
  </div>`;
}

export function renderEdgeInspector(edge, source, target) {
  const empty = escapeHtml(t("common.unknown"));
  const sourceLabel = source ? escapeHtml(source.label) : empty;
  const targetLabel = target ? escapeHtml(target.label) : empty;
  const relationOptions = RELATIONS.map(
    (relation) => `<option value="${escapeHtml(t(`relation.${relation}`))}"></option>`
  ).join("");
  return `<div class="inspector-content">
    <header class="inspector-head">
      <span class="node-badge color-slate">${icon("git-branch")}</span>
      <div class="inspector-title">
        <p class="eyebrow" data-i18n="inspector.edge">Relationship details</p>
        <h2>${escapeHtml(t("inspector.relationship"))}</h2>
      </div>
      <button type="button" class="icon-button" data-action="close-inspector"
              data-tooltip="common.close" data-i18n-aria="common.close" aria-label="Close">${icon("x")}</button>
    </header>
    <div class="inspector-scroll">
      <div class="edge-endpoints">
        <div class="edge-endpoint">
          <span class="field-hint" data-i18n="inspector.source">Source</span>
          <strong>${sourceLabel}</strong>
        </div>
        <div class="edge-endpoint">
          <span class="field-hint" data-i18n="inspector.target">Target</span>
          <strong>${targetLabel}</strong>
        </div>
      </div>
      <label class="field">
        <span data-i18n="graph.relation">Relationship</span>
        <input id="edge-label" class="input" list="edge-relation-options" value="${escapeHtml(edge.label)}" maxlength="120">
        <datalist id="edge-relation-options">${relationOptions}</datalist>
      </label>
      <label class="field">
        <span data-i18n="inspector.notes">Notes</span>
        <textarea id="edge-notes" class="textarea" rows="5"
                  placeholder="${escapeHtml(t("inspector.notesPlaceholder"))}">${escapeHtml(edge.notes || "")}</textarea>
      </label>
      <p class="inspector-note" data-i18n="inspector.unsavedNote">Edits are kept locally until you save.</p>
    </div>
    <footer class="inspector-footer">
      <button type="button" class="button outline danger-text" data-action="delete-edge">
        ${icon("trash-2")}<span data-i18n="inspector.deleteEdge">Delete relationship</span>
      </button>
    </footer>
  </div>`;
}
