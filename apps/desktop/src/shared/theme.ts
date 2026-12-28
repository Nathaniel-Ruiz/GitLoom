import { useCallback, useEffect, useState } from "react";

export type AppTheme = "dark" | "gray" | "light";

export const THEME_STORAGE_KEY = "gitloom.theme";

export const THEME_OPTIONS: ReadonlyArray<{
  id: AppTheme;
  label: string;
  description: string;
  previewBg: string;
  previewSurface: string;
  previewBorder: string;
}> = [
  {
    id: "dark",
    label: "Oscuro",
    description: "Midnight deep contrast (#0d1117)",
    previewBg: "#0d1117",
    previewSurface: "#131922",
    previewBorder: "#253042",
  },
  {
    id: "gray",
    label: "Gris",
    description: "Soft dimmed graphite (#1c2128)",
    previewBg: "#1c2128",
    previewSurface: "#22272e",
    previewBorder: "#373e47",
  },
  {
    id: "light",
    label: "Claro",
    description: "Clean daylight canvas (#ffffff)",
    previewBg: "#ffffff",
    previewSurface: "#f3f5f8",
    previewBorder: "#d0d7de",
  },
];

export function isAppTheme(value: unknown): value is AppTheme {
  return value === "dark" || value === "gray" || value === "light";
}

export function getStoredTheme(): AppTheme {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isAppTheme(raw) ? raw : "dark";
  } catch {
    return "dark";
  }
}

export function applyThemeToDom(theme: AppTheme): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = theme === "light" ? "light" : "dark";
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<AppTheme>(() => getStoredTheme());

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY && isAppTheme(event.newValue)) {
        setThemeState(event.newValue);
        applyThemeToDom(event.newValue);
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const setTheme = useCallback((next: AppTheme) => {
    setThemeState(next);
    applyThemeToDom(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const cycleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "gray" : theme === "gray" ? "light" : "dark");
  }, [theme, setTheme]);

  return { theme, setTheme, cycleTheme };
}
