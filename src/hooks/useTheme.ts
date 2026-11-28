"use client";

import { useCallback, useEffect, useState } from "react";
import {
  resolveEffectiveTheme,
  resolveScheduledTheme,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type ThemePreference,
} from "@/lib/theme";

function applyThemeToDocument(
  resolved: ResolvedTheme,
  preference: ThemePreference
) {
  if (typeof document === "undefined") return;

  document.documentElement.dataset.theme = resolved;

  const colorSchemeMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]'
  );
  if (colorSchemeMeta) {
    colorSchemeMeta.content = resolved;
  }

  const themeColorMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]'
  );
  if (themeColorMeta) {
    themeColorMeta.content = resolved === "dark" ? "#0f172a" : "#f6f6f3";
  }

  // Keep preference dataset attribute for debugging/styling if needed
  document.documentElement.dataset.themePref = preference;
}

function readStoredPreference(): ThemePreference {
  if (typeof window === "undefined") return "auto";
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === "light" || raw === "dark") return raw;
  } catch {
    // ignore storage errors
  }
  return "auto";
}

export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>("auto");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("light");

  // Sync on mount and listen to cross-tab storage changes + minute clock ticks
  useEffect(() => {
    const sync = (pref?: ThemePreference) => {
      const nextPref = pref ?? readStoredPreference();
      const nextResolved = resolveEffectiveTheme(nextPref);
      setPreference(nextPref);
      setResolvedTheme(nextResolved);
      applyThemeToDocument(nextResolved, nextPref);
    };

    sync();

    // Check every 30s so auto mode switches right at 05:00 and 18:00
    const intervalId = window.setInterval(() => {
      const currentPref = readStoredPreference();
      if (currentPref === "auto") {
        sync("auto");
      }
    }, 30_000);

    const handleStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY) {
        sync();
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const setThemePreference = useCallback((nextPref: ThemePreference) => {
    try {
      if (nextPref === "auto") {
        window.localStorage.removeItem(THEME_STORAGE_KEY);
      } else {
        window.localStorage.setItem(THEME_STORAGE_KEY, nextPref);
      }
    } catch {
      // Theme still applies even if storage is blocked
    }
    const nextResolved = resolveEffectiveTheme(nextPref);
    setPreference(nextPref);
    setResolvedTheme(nextResolved);
    applyThemeToDocument(nextResolved, nextPref);
  }, []);

  /**
   * Smart 1-tap toggle: switches to the opposite of what is currently rendered.
   * If that matches the current time-of-day schedule, returns cleanly to "auto"
   * so future 05:00 / 18:00 transitions keep working automatically.
   */
  const toggleTheme = useCallback(() => {
    const scheduled = resolveScheduledTheme();
    const target: ResolvedTheme = resolvedTheme === "dark" ? "light" : "dark";
    const nextPref: ThemePreference = target === scheduled ? "auto" : target;
    setThemePreference(nextPref);
  }, [resolvedTheme, setThemePreference]);

  return {
    preference,
    resolvedTheme,
    isDark: resolvedTheme === "dark",
    setThemePreference,
    toggleTheme,
  };
}
