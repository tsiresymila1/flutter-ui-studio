import type { TextStyleProps, ColorRole, ColorValue } from "./values";
import type { ThemeDefinition } from "./types";

/**
 * Resolves a color value (literal, token or scheme role) to `#RRGGBB`/`#AARRGGBB`, or `undefined` if the token is
 * missing or a role is used without a scheme.
 */
export function resolveColorHex(color: ColorValue | undefined, theme: ThemeDefinition, scheme?: Partial<Record<ColorRole, string>> & { isDark?: boolean }): string | undefined {
  if (!color) return undefined;
  if ("hex" in color) return color.hex;
  if ("role" in color) return scheme?.[color.role];
  const token = theme.colors.find((t) => t.id === color.tokenId);
  return scheme?.isDark && token?.darkValue ? token.darkValue : token?.value;
}

/** Flutter hex is `#AARRGGBB`; CSS hex is `#RRGGBBAA`. This converts to an unambiguous `rgba()`/`#RRGGBB`. */
export function hexToCss(hex: string): string {
  if (hex.length === 7) return hex;
  const a = parseInt(hex.slice(1, 3), 16) / 255;
  const r = parseInt(hex.slice(3, 5), 16);
  const g = parseInt(hex.slice(5, 7), 16);
  const b = parseInt(hex.slice(7, 9), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.round(a * 1000) / 1000})`;
}

/** Material 3 surface-tint opacity per elevation, interpolated linearly (`ElevationOverlay`): 0→0, 1→5%, 3→8%, 6→11%, 8→12%, 12→14%. */
export function surfaceTintOpacity(elevation: number): number {
  const table: [number, number][] = [[0, 0], [1, 0.05], [3, 0.08], [6, 0.11], [8, 0.12], [12, 0.14]];
  if (elevation <= 0) return 0;
  for (let i = 1; i < table.length; i += 1) {
    const [e0, o0] = table[i - 1];
    const [e1, o1] = table[i];
    if (elevation <= e1) return o0 + ((o1 - o0) * (elevation - e0)) / (e1 - e0);
  }
  return table[table.length - 1][1];
}

/** `base` with the surface tint blended on top for `elevation` (what Flutter paints for a raised `Material` with a tint). */
export function applySurfaceTint(baseHex: string, tintHex: string, elevation: number): string {
  const a = surfaceTintOpacity(elevation);
  if (a === 0) return baseHex;
  const rgb = (h: string) => [parseInt(h.slice(-6, -4), 16), parseInt(h.slice(-4, -2), 16), parseInt(h.slice(-2), 16)];
  const [br, bg, bb] = rgb(baseHex);
  const [tr, tg, tb] = rgb(tintHex);
  const mix = (b: number, t: number) => Math.round(b + (t - b) * a).toString(16).padStart(2, "0");
  return `#${mix(br, tr)}${mix(bg, tg)}${mix(bb, tb)}`.toUpperCase();
}

/** Opacity of a `#RRGGBB`/`#AARRGGBB` hex, 0–100 (`#RRGGBB` is opaque). */
export function hexOpacity(hex: string): number {
  return hex.length === 9 ? Math.round((parseInt(hex.slice(1, 3), 16) / 255) * 100) : 100;
}

/** Sets the opacity (0–100) of a hex: `#RRGGBB` when opaque, else Flutter's `#AARRGGBB`. Keeps the RGB part. */
export function hexWithOpacity(hex: string, percent: number): string {
  const rgb = hex.slice(-6).toUpperCase();
  const pct = Math.min(100, Math.max(0, Math.round(percent)));
  if (pct === 100) return `#${rgb}`;
  return `#${Math.round((pct / 100) * 255).toString(16).padStart(2, "0").toUpperCase()}${rgb}`;
}

/** Normalizes to Flutter's `0xAARRGGBB` literal digits (uppercase). */
export function hexToFlutterArgb(hex: string): string {
  const digits = hex.slice(1).toUpperCase();
  return digits.length === 6 ? `FF${digits}` : digits;
}

/** Applies the referenced text style token first, then explicit fields on top. */
export function resolveTextStyle(style: TextStyleProps | undefined, theme: ThemeDefinition): Omit<TextStyleProps, "tokenId"> {
  if (!style) return {};
  const { tokenId, ...own } = style;
  const base = tokenId ? (theme.textStyles.find((t) => t.id === tokenId)?.style ?? {}) : {};
  const merged: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(own)) if (v !== undefined) merged[k] = v;
  return merged as Omit<TextStyleProps, "tokenId">;
}
