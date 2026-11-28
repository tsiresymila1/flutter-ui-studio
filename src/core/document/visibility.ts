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

export const VISIBILITY_ELSE_IF_LIMIT = 8;
/** Extra conditions tried in order after `when` fails; the widget shows when any of them holds. */
export type VisibilityElseIf = Condition[];

export type Visibility = { when: Condition; elseIf?: VisibilityElseIf; else: ElseMode };
export const visibilitySchema: z.ZodType<Visibility> = z.strictObject({
  when: conditionSchema,
  elseIf: z.array(conditionSchema).max(VISIBILITY_ELSE_IF_LIMIT).optional(),
  else: z.enum(ELSE_MODES),
});

/** A visibility condition on a piece of screen chrome: it can only be removed (there is no space to keep). */
export type PartVisibility = { when: Condition; elseIf?: VisibilityElseIf; else: "remove" };
export const partVisibilitySchema: z.ZodType<PartVisibility> = z.strictObject({
  when: conditionSchema,
  elseIf: z.array(conditionSchema).max(VISIBILITY_ELSE_IF_LIMIT).optional(),
  else: z.literal("remove"),
});

/** Whether any of a visibility's conditions holds. Shared by the canvas, the scaffold preview and the Dart export. */
export const visibilityHolds = (v: { when: Condition; elseIf?: VisibilityElseIf } | undefined, holds: (condition: Condition) => boolean): boolean =>
  !v || holds(v.when) || (v.elseIf ?? []).some(holds);

/* ------------------------------------------------------------- conditional values */

export const PROP_RULE_LIMIT = 8;
/** `when <condition> -> value`: the first rule of a property whose condition holds gives its value. */
export type PropRule = { when: Condition; value: unknown };
/** Per property path (dotted, list items by index: `style.fontSize`, `actions.0.color`), its rules. */
export type PropRules = Record<string, PropRule[]>;
export const propRuleSchema: z.ZodType<PropRule> = z.strictObject({ when: conditionSchema, value: z.unknown() }).refine((r) => r.value !== undefined, { message: "a rule needs a value", path: ["value"] }) as z.ZodType<PropRule>;
export const propRulesSchema: z.ZodType<PropRules> = z.record(z.string().min(1), z.array(propRuleSchema).min(1).max(PROP_RULE_LIMIT));

/** Explicit value used when no rule of a property matches. Absent = the value in the property row (the old default). */
export type PropElse = Record<string, { value: unknown }>;
export const propElseSchema: z.ZodType<PropElse> = z.record(z.string().min(1), z.strictObject({ value: z.unknown() }).refine((e) => e.value !== undefined, { message: "an else needs a value", path: ["value"] })) as z.ZodType<PropElse>;
