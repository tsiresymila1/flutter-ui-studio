import { Hct, MaterialDynamicColors, SchemeTonalSpot, argbFromHex, hexFromArgb } from "@material/material-color-utilities";
import type { AppTheme } from "@/core/document";

/** The Material 3 color roles the canvas preview paints with (`#RRGGBB`). */
export type MaterialScheme = {
  isDark: boolean;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  surface: string;
  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHighest: string;
  error: string;
};

/** What the canvas used before app themes existed (Material 3 baseline); kept for projects without `theme.app`. */
export const BASELINE_SCHEME: MaterialScheme = {
  isDark: false,
  primary: "#6750A4",
  onPrimary: "#FFFFFF",
  primaryContainer: "#EADDFF",
  onPrimaryContainer: "#21005D",
  secondaryContainer: "#E8DEF8",
  onSecondaryContainer: "#1D192B",
  surface: "#FFFFFF",
  onSurface: "#1C1B1F",
  onSurfaceVariant: "#49454F",
  outline: "#79747E",
  outlineVariant: "#CAC4D0",
  surfaceContainerLow: "#F7F2FA",
  surfaceContainer: "#F3EDF7",
  surfaceContainerHighest: "#E6E0E9",
  error: "#B3261E",
};

const ROLES = [
  "primary",
  "onPrimary",
  "primaryContainer",
  "onPrimaryContainer",
  "secondaryContainer",
  "onSecondaryContainer",
  "surface",
  "onSurface",
  "onSurfaceVariant",
  "outline",
  "outlineVariant",
  "surfaceContainerLow",
  "surfaceContainer",
  "surfaceContainerHighest",
  "error",
] as const;

const cache = new Map<string, MaterialScheme>();

/**
 * `ColorScheme.fromSeed(seedColor, brightness)` as Flutter computes it (tonal-spot scheme from Material Color Utilities).
 * `system` theme mode previews as light.
 */
export function schemeFromSeed(seedHex: string, dark: boolean): MaterialScheme {
  const key = `${seedHex.toUpperCase()}|${dark}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const seed = argbFromHex(`#${seedHex.slice(-6)}`);
  const dynamic = new SchemeTonalSpot(Hct.fromInt(seed), dark, 0);
  const out = { isDark: dark } as MaterialScheme;
  for (const role of ROLES) out[role] = hexFromArgb(MaterialDynamicColors[role].getArgb(dynamic)).toUpperCase();
  cache.set(key, out);
  return out;
}

/** The scheme the canvas paints with: the app theme's seed scheme, or the baseline when there is none. */
export function canvasScheme(app: AppTheme | undefined): MaterialScheme {
  return app ? schemeFromSeed(app.seedColor, app.themeMode === "dark") : BASELINE_SCHEME;
}
