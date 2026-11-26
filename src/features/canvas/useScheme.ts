import { useMemo } from "react";
import type { ThemeDefinition } from "@/core/document";
import { canvasScheme, defaultBrightness, type Brightness, type MaterialScheme } from "@/core/theme";
import { useEditorStore } from "@/features/editor/store";

/** The brightness the canvas is showing: the author's toggle, else the app theme's mode. */
export function useBrightness(theme: ThemeDefinition): Brightness {
  const chosen = useEditorStore((s) => s.previewBrightness);
  return theme.app ? (chosen ?? defaultBrightness(theme.app)) : "light";
}

/** The color scheme of the shown brightness (seed scheme + that mode's role overrides). */
export function useCanvasScheme(theme: ThemeDefinition): MaterialScheme {
  const brightness = useBrightness(theme);
  return useMemo(() => canvasScheme(theme.app, brightness), [theme.app, brightness]);
}
