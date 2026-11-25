import type { TextStyleProps, ColorRole, ColorValue } from "./values";
import type { ThemeDefinition } from "./types";

/**
 * Resolves a color value (literal, token or scheme role) to `#RRGGBB`/`#AARRGGBB`, or `undefined` if the token is
 * missing or a role is used without a scheme.
 */
export function resolveColorHex(color: ColorValue | undefined, theme: ThemeDefinition, scheme?: Partial<Record<ColorRole, string>>): string | undefined {
  if (!color) return undefined;
  if ("hex" in color) return color.hex;
  if ("role" in color) return scheme?.[color.role];
  return theme.colors.find((t) => t.id === color.tokenId)?.value;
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
