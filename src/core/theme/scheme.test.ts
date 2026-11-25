import { describe, expect, it } from "vitest";
import { BASELINE_SCHEME, canvasScheme, schemeFromSeed } from "./scheme";

describe("schemeFromSeed", () => {
  it("matches Flutter's ColorScheme.fromSeed for the Material baseline seed", () => {
    const s = schemeFromSeed("#6750A4", false);
    expect(s.primary).toBe("#65558F");
    expect(s.onPrimary).toBe("#FFFFFF");
    expect(s.surface).toBe("#FDF7FF");
  });

  it("changes every role family with the seed and the brightness", () => {
    const teal = schemeFromSeed("#00796B", false);
    expect(teal.primary).not.toBe(schemeFromSeed("#6750A4", false).primary);
    const dark = schemeFromSeed("#00796B", true);
    expect(dark.isDark).toBe(true);
    expect(dark.surface).not.toBe(teal.surface);
    expect(dark.onSurface).not.toBe(teal.onSurface);
  });

  it("uses the baseline without an app theme, and previews 'system' as light", () => {
    expect(canvasScheme(undefined)).toBe(BASELINE_SCHEME);
    expect(canvasScheme({ seedColor: "#00796B", themeMode: "system", useMaterial3: true }).isDark).toBe(false);
    expect(canvasScheme({ seedColor: "#00796B", themeMode: "dark", useMaterial3: true }).isDark).toBe(true);
  });
});
