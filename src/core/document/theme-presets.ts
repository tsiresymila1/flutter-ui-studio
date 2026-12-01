/** Curated Material 3 seed palettes for the theme editor. */
export type ThemePreset = { id: string; name: string; seed: string; accent: string };

export const THEME_PRESETS: readonly ThemePreset[] = [
  { id: "indigo", name: "Indigo", seed: "#5B4AF7", accent: "#8B7BFF" },
  { id: "ocean", name: "Ocean", seed: "#0284C7", accent: "#38BDF8" },
  { id: "forest", name: "Forest", seed: "#059669", accent: "#34D399" },
  { id: "sunset", name: "Sunset", seed: "#EA580C", accent: "#FB923C" },
  { id: "rose", name: "Rose", seed: "#E11D48", accent: "#FB7185" },
  { id: "violet", name: "Violet", seed: "#7C3AED", accent: "#A78BFA" },
];

export const PRESET_FONTS = [
  { value: "", label: "Default (Roboto)" },
  { value: "Inter", label: "Inter" },
  { value: "Georgia", label: "Georgia" },
  { value: "monospace", label: "Monospace" },
];
