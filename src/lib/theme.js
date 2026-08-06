const STORAGE_KEY = "theme";

export function systemPrefersDark() {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

export function readStoredTheme() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === "dark" || stored === "light") return stored;
  return null;
}

export function getInitialTheme() {
  return readStoredTheme() ?? (systemPrefersDark() ? "dark" : "light");
}

export function applyTheme(theme) {
  const dark = theme === "dark";
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

export function setTheme(theme) {
  localStorage.setItem(STORAGE_KEY, theme);
  applyTheme(theme);
  return theme;
}

export function toggleTheme() {
  const next = getInitialTheme() === "dark" ? "light" : "dark";
  return setTheme(next);
}

export function initTheme() {
  applyTheme(getInitialTheme());
}
