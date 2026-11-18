import { useCallback, useEffect, useState } from "react";

/**
 * Platform console appearance. The preference is stored only in this browser: no account or
 * server setting exists for it. It applies while the platform console is open and is removed when
 * the console unmounts, so school workspaces keep their own appearance.
 */
export type ThemePreference = "light" | "dark" | "system";

export const THEME_PREFERENCES: readonly ThemePreference[] = ["light", "dark", "system"];
const storageKey = "elimara_platform_theme";
const darkQuery = "(prefers-color-scheme: dark)";

function isThemePreference(value: unknown): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

export function readThemePreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(storageKey);
    return isThemePreference(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

/** Returns false when the browser refused to store the preference. */
function saveThemePreference(preference: ThemePreference): boolean {
  try {
    window.localStorage.setItem(storageKey, preference);
    return true;
  } catch {
    return false;
  }
}

function prefersDark(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(darkQuery).matches;
}

export function usePlatformTheme() {
  const [preference, setPreferenceState] = useState<ThemePreference>(readThemePreference);
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    const root = document.documentElement;
    const apply = () =>
      root.classList.toggle(
        "dark",
        preference === "dark" || (preference === "system" && prefersDark()),
      );
    apply();
    const media =
      preference === "system" && typeof window.matchMedia === "function"
        ? window.matchMedia(darkQuery)
        : null;
    media?.addEventListener?.("change", apply);
    return () => {
      media?.removeEventListener?.("change", apply);
      root.classList.remove("dark");
    };
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    setSaved(saveThemePreference(next));
  }, []);

  return { preference, setPreference, saved };
}
