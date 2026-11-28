export type ThemePreference = "auto" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "onibus-rio:theme:v1";

/**
 * Automatic schedule requested by user:
 * - 05:00 to 17:59 -> "light"
 * - 18:00 to 04:59 -> "dark"
 */
export function resolveScheduledTheme(date: Date = new Date()): ResolvedTheme {
  const hour = date.getHours();
  return hour >= 5 && hour < 18 ? "light" : "dark";
}

export function resolveEffectiveTheme(
  preference: ThemePreference,
  date: Date = new Date()
): ResolvedTheme {
  if (preference === "light" || preference === "dark") {
    return preference;
  }
  return resolveScheduledTheme(date);
}
