import { Hct, MaterialDynamicColors, SchemeTonalSpot, argbFromHex, hexFromArgb } from "@material/material-color-utilities";
import { COLOR_ROLES, type AppTheme, type ColorRole } from "@/core/document";

/** One `#RRGGBB` color per Material 3 role (`ColorScheme` field of the same name). */
export type MaterialScheme = Record<ColorRole, string> & { isDark: boolean };

/** Flutter's own default light scheme (`_colorSchemeLightM3` in theme_data.dart): what an app without `theme.app` renders with. */
export const BASELINE_SCHEME: MaterialScheme = {
  isDark: false,
  primary: "#6750A4",
  onPrimary: "#FFFFFF",
  primaryContainer: "#EADDFF",
  onPrimaryContainer: "#4F378B",
  secondary: "#625B71",
  onSecondary: "#FFFFFF",
  secondaryContainer: "#E8DEF8",
  onSecondaryContainer: "#4A4458",
  tertiary: "#7D5260",
  onTertiary: "#FFFFFF",
  tertiaryContainer: "#FFD8E4",
  onTertiaryContainer: "#633B48",
  error: "#B3261E",
  onError: "#FFFFFF",
  errorContainer: "#F9DEDC",
  onErrorContainer: "#8C1D18",
  surface: "#FEF7FF",
  onSurface: "#1D1B20",
  onSurfaceVariant: "#49454F",
  surfaceContainerLowest: "#FFFFFF",
  surfaceContainerLow: "#F7F2FA",
  surfaceContainer: "#F3EDF7",
  surfaceContainerHigh: "#ECE6F0",
  surfaceContainerHighest: "#E6E0E9",
  outline: "#79747E",
  outlineVariant: "#CAC4D0",
  inverseSurface: "#322F35",
  onInverseSurface: "#F5EFF7",
  inversePrimary: "#D0BCFF",
};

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
  for (const role of COLOR_ROLES) {
    // Material Color Utilities names this role `inverseOnSurface`; Flutter's ColorScheme calls it `onInverseSurface`.
    const dynamicColor = MaterialDynamicColors[role === "onInverseSurface" ? "inverseOnSurface" : role];
    out[role] = hexFromArgb(dynamicColor.getArgb(dynamic)).toUpperCase();
  }
  cache.set(key, out);
  return out;
}

export type Brightness = "light" | "dark";

/** The brightness the canvas shows when the author has not picked one: the app theme's mode (`system` previews as light). */
export const defaultBrightness = (app: AppTheme | undefined): Brightness => (app?.themeMode === "dark" ? "dark" : "light");

/**
 * The scheme the canvas paints with: the seed scheme of the shown brightness with that mode's role overrides applied
 * (exactly what `ColorScheme.fromSeed(...).copyWith(...)` exports), or the baseline when there is no app theme.
 */
export function canvasScheme(app: AppTheme | undefined, brightness: Brightness = defaultBrightness(app)): MaterialScheme {
  if (!app) return BASELINE_SCHEME;
  const dark = brightness === "dark";
  const seed = dark ? (app.dark?.seedColor ?? app.seedColor) : app.seedColor;
  const overrides = dark ? app.dark?.overrides : app.lightOverrides;
  const base = schemeFromSeed(seed, dark);
  if (!overrides || Object.keys(overrides).length === 0) return base;
  const out: MaterialScheme = { ...base };
  for (const role of COLOR_ROLES) {
    const hex = overrides[role];
    if (hex) out[role] = `#${hex.slice(-6).toUpperCase()}`;
  }
  return out;
}
