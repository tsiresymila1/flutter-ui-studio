import { z } from "zod";

/** Curated Material icon subset (`Icons.<name>` in Dart). Extend deliberately; every entry is exported as-is. */
export const ICON_NAMES = [
  "star",
  "home",
  "search",
  "settings",
  "person",
  "favorite",
  "add",
  "close",
  "menu",
  "arrow_back",
  "arrow_forward",
  "check",
  "delete",
  "edit",
  "share",
  "notifications",
  "mail",
  "phone",
  "camera_alt",
  "info",
  "shopping_cart",
  "calendar_today",
  "location_on",
  "lock",
] as const;

export const iconNameSchema = z.enum(ICON_NAMES);
export type IconName = z.infer<typeof iconNameSchema>;
