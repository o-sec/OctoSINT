let incognito = false;

export function configureTheme({ noPersist = false } = {}) {
  incognito = noPersist;
}

export function getTheme() {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

export function applyTheme(theme, { persist = true } = {}) {
  const value = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", value);
  if (persist && !incognito) {
    try {
      localStorage.setItem("octosint-theme", value);
    } catch (error) {}
  }
  window.dispatchEvent(new CustomEvent("octothemechange", { detail: { theme: value } }));
  return value;
}

export function toggleTheme(options = {}) {
  return applyTheme(getTheme() === "dark" ? "light" : "dark", options);
}
