/** Animation presets shared by the studio (canvas/inspector) and generated Flutter. */
export const ENTRANCE_PRESETS = ["none", "fade", "slideUp", "scale"] as const;
export type EntrancePreset = (typeof ENTRANCE_PRESETS)[number];
export const PAGE_TRANSITIONS = ["default", "fade", "slide", "scale"] as const;
export type PageTransition = (typeof PAGE_TRANSITIONS)[number];

export type WidgetAnimation = { preset: EntrancePreset; durationMs: number };

export const DEFAULT_ANIMATION: WidgetAnimation = { preset: "fade", durationMs: 300 };
export const animationLabel = (preset: EntrancePreset): string =>
  ({ none: "None", fade: "Fade in", slideUp: "Slide up", scale: "Scale in" } as Record<EntrancePreset, string>)[preset];

/** Whether a widget has a visible entrance animation. */
export const hasEntrance = (animation: WidgetAnimation | undefined): boolean => Boolean(animation && animation.preset !== "none" && animation.durationMs > 0);
