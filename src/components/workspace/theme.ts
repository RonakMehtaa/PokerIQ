const themeStorageKey = "pokeriq-theme";

export const themeInitialization = `try {
  if (localStorage.getItem("${themeStorageKey}") === "light") {
    document.documentElement.dataset.theme = "light";
  }
} catch {}`;

export function toggleTheme() {
  const root = document.documentElement;
  const next = root.dataset.theme === "light" ? "dark" : "light";
  root.dataset.theme = next;
  try {
    localStorage.setItem(themeStorageKey, next);
  } catch {
    // The theme remains available for this page when storage is restricted.
  }
}
