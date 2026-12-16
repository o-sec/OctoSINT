const STORAGE_KEY = "octosint-shortcuts";

export const SHORTCUT_DEFAULTS = Object.freeze({
  select: "c",
  connect: "v"
});

const ACTIONS = Object.keys(SHORTCUT_DEFAULTS);

function normalizeKey(value) {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return "";
  const [first] = Array.from(text);
  if (!first || /\s/.test(first)) return "";
  return first;
}

function sanitize(raw) {
  const next = { ...SHORTCUT_DEFAULTS };
  if (!raw || typeof raw !== "object") return next;
  ACTIONS.forEach((action) => {
    const key = normalizeKey(raw[action]);
    if (key) next[action] = key;
  });
  if (next.select === next.connect) return { ...SHORTCUT_DEFAULTS };
  return next;
}

function loadShortcuts() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return { ...SHORTCUT_DEFAULTS };
    return sanitize(JSON.parse(stored));
  } catch (error) {
    return { ...SHORTCUT_DEFAULTS };
  }
}

let shortcuts = loadShortcuts();

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(shortcuts));
  } catch (error) {}
}

function announce() {
  window.dispatchEvent(new CustomEvent("octoshortcutschange", { detail: { shortcuts: { ...shortcuts } } }));
}

export function getShortcuts() {
  return { ...shortcuts };
}

export function updateShortcut(action, value, { persist: shouldPersist = true } = {}) {
  if (!ACTIONS.includes(action)) return false;
  const key = normalizeKey(value);
  if (!key) return false;
  const next = { ...shortcuts, [action]: key };
  if (next.select === next.connect) return false;
  shortcuts = next;
  if (shouldPersist) persist();
  announce();
  return true;
}

export function resetShortcuts({ persist: shouldPersist = true } = {}) {
  shortcuts = { ...SHORTCUT_DEFAULTS };
  if (shouldPersist) persist();
  announce();
}
