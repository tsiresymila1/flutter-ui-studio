import { z } from "zod";
import { conditionSchema, type Condition } from "./flow-model";

/**
 * The shape of a visibility condition, shared by widgets and by the screen chrome (app bar, drawer, bottom navigation...).
 * Kept apart from `conditional.ts` (which needs the whole document model) so `scaffold.ts` can use it without an import cycle.
 */

export const ELSE_MODES = ["remove", "keepSpace"] as const;
/** What happens while the condition is false: the widget is left out, or it keeps its space (`Visibility(maintainSize: true)`). */
export type ElseMode = (typeof ELSE_MODES)[number];
export const ELSE_MODE_LABEL: Record<ElseMode, string> = { remove: "Remove it", keepSpace: "Hide it, keep the space" };

export type Visibility = { when: Condition; else: ElseMode };
export const visibilitySchema: z.ZodType<Visibility> = z.strictObject({ when: conditionSchema, else: z.enum(ELSE_MODES) });

/** A visibility condition on a piece of screen chrome: it can only be removed (there is no space to keep). */
export type PartVisibility = { when: Condition; else: "remove" };
export const partVisibilitySchema: z.ZodType<PartVisibility> = z.strictObject({ when: conditionSchema, else: z.literal("remove") });
