import { z } from "zod";
import { getPathValue, overrideValueError } from "./components";
import { conditionSchema, type Condition, type Operand } from "./flow-model";
import { conditionProblems } from "./flows";
import { findProperty, isExposableControl } from "./registry";
import type { UseOwner } from "./state";
import type { ProjectDocument, WidgetNode } from "./types";

/**
 * Conditional UI. Both features are stored on the node, next to `editor`, so the widget props stay untouched:
 * - `visibleWhen`: the widget is shown only while the condition holds; otherwise it is removed or keeps its space.
 * - `propRules`: per prop path, a list of `when <condition> → value` rules; the first match wins, the normal prop value is the default.
 * Conditions are the flow `Condition` over variables and literal values (read live in the generated Dart).
 */

export const ELSE_MODES = ["remove", "keepSpace"] as const;
/** What happens while the condition is false: the widget is left out, or it keeps its space (`Visibility(maintainSize: true)`). */
export type ElseMode = (typeof ELSE_MODES)[number];
export const ELSE_MODE_LABEL: Record<ElseMode, string> = { remove: "Remove it", keepSpace: "Hide it, keep the space" };

export type Visibility = { when: Condition; else: ElseMode };
export const visibilitySchema: z.ZodType<Visibility> = z.strictObject({ when: conditionSchema, else: z.enum(ELSE_MODES) });

export const PROP_RULE_LIMIT = 8;
export type PropRule = { when: Condition; value: unknown };
export type PropRules = Record<string, PropRule[]>;
export const propRuleSchema: z.ZodType<PropRule> = z.strictObject({ when: conditionSchema, value: z.unknown() }).refine((r) => r.value !== undefined, { message: "a rule needs a value", path: ["value"] }) as z.ZodType<PropRule>;
export const propRulesSchema: z.ZodType<PropRules> = z.record(z.string().min(1), z.array(propRuleSchema).min(1).max(PROP_RULE_LIMIT));

/** Widgets that must stay a direct child of their parent (Flex, Stack): wrapping them in `Visibility` would break the layout. */
const PARENT_DATA_WIDGETS: ReadonlySet<string> = new Set(["Expanded", "Flexible", "Spacer", "Positioned"]);

/** Whether the `Hide it, keep the space` mode works for this widget. */
export const canKeepSpace = (node: WidgetNode): boolean => !PARENT_DATA_WIDGETS.has(node.type);

export const hasConditions = (node: WidgetNode): boolean => node.visibleWhen !== undefined || (node.propRules !== undefined && Object.keys(node.propRules).length > 0);

/** Why `node` cannot have a visibility condition, or `null`. */
export function visibilityNodeError(node: WidgetNode): string | null {
  if (node.type === "Unsupported") return "Unsupported widgets cannot be edited";
  if (node.type === "SlotContent") return "Slot content is not a widget; put the condition on a widget inside it";
  return null;
}

/** Why `path` of `node` cannot change with conditions, or `null`. Same props as component parameters (text, number, yes/no, color, size, spacing). */
export function rulePropError(node: WidgetNode, path: string): string | null {
  if (node.type === "Unsupported") return "Unsupported widgets cannot be edited";
  if (node.type === "ComponentInstance" || node.type === "CustomWidget" || node.type === "SlotContent") return `${node.type} props cannot change with conditions; put a condition on the widgets inside the component instead`;
  const descriptor = findProperty(node.type, path);
  if (!descriptor) return `"${path}" is not an editable property of ${node.type}`;
  if (!isExposableControl(descriptor.control) || descriptor.control.kind === "action") return `${descriptor.label} cannot change with conditions (only text, number, yes/no, color, size and spacing properties can)`;
  return null;
}

/** Whether a property can have rules (cheap check for the inspector). */
export const canHaveRules = (node: WidgetNode, path: string): boolean => rulePropError(node, path) === null;

function propsOf(node: WidgetNode): Record<string, unknown> {
  return (node.type === "Unsupported" ? {} : node.props) as Record<string, unknown>;
}

/** Why `value` is not valid for `path` of `node` (checked against the widget's own props schema), or `null`. */
export function ruleValueError(node: WidgetNode, path: string, value: unknown): string | null {
  return overrideValueError(node, path, value);
}

/** The first problem of the conditions of `node` (visibility, then each rule), or `null`. */
export function nodeConditionError(doc: ProjectDocument, node: WidgetNode, owner: UseOwner): string | null {
  if (node.visibleWhen) {
    const nodeProblem = visibilityNodeError(node);
    if (nodeProblem) return `Visibility: ${nodeProblem}`;
    if (node.visibleWhen.else === "keepSpace" && !canKeepSpace(node)) return `Visibility: ${node.type} must stay a direct child of its parent, so it can only be removed (not kept as space)`;
    const problem = conditionProblems(doc, node.visibleWhen.when, owner)[0];
    if (problem) return `Visibility: ${problem}`;
  }
  for (const [path, rules] of Object.entries(node.propRules ?? {})) {
    const label = node.type === "Unsupported" ? path : (findProperty(node.type, path)?.label ?? path);
    const propProblem = rulePropError(node, path);
    if (propProblem) return propProblem;
    for (const [i, rule] of rules.entries()) {
      const at = `${label} rule ${i + 1}`;
      const problem = conditionProblems(doc, rule.when, owner)[0];
      if (problem) return `${at}: ${problem}`;
      const valueProblem = ruleValueError(node, path, rule.value);
      if (valueProblem) return `${at}: ${valueProblem}`;
    }
  }
  return null;
}

export function subtreeConditionError(doc: ProjectDocument, node: WidgetNode, owner: UseOwner): string | null {
  const own = nodeConditionError(doc, node, owner);
  if (own) return own;
  for (const child of node.children) {
    const error = subtreeConditionError(doc, child, owner);
    if (error) return error;
  }
  return null;
}

/** Rules whose prop is not set on the widget are dead: the generated code has no argument to put them on. */
export function unusedRulePaths(node: WidgetNode): string[] {
  return Object.keys(node.propRules ?? {}).filter((path) => getPathValue(propsOf(node), path) === undefined);
}

/* --------------------------------------------------------------- evaluation */

type Value = string | number | boolean;
/** What the canvas knows: variables at their initial values, and how `{{state.x}}` in a literal text reads. */
export type ConditionEnv = { variable: (variableId: string) => Value | undefined; text?: (text: string) => string };

function operandValue(op: Operand, env: ConditionEnv): Value | undefined {
  if (op.type === "value") return typeof op.value === "string" && env.text ? env.text(op.value) : op.value;
  if (op.type === "variable") return env.variable(op.variableId);
  return undefined;
}

/** Evaluates a condition (what the canvas shows: variables at their initial values). A side without a value makes the comparison false. */
export function evaluateCondition(c: Condition, env: ConditionEnv): boolean {
  switch (c.type) {
    case "and":
      return c.items.every((i) => evaluateCondition(i, env));
    case "or":
      return c.items.some((i) => evaluateCondition(i, env));
    case "not":
      return !evaluateCondition(c.item, env);
    case "compare": {
      const l = operandValue(c.left, env);
      const r = operandValue(c.right, env);
      if (l === undefined || r === undefined) return false;
      if (c.op === "eq") return l === r;
      if (c.op === "ne") return l !== r;
      if (typeof l !== "number" || typeof r !== "number") return false;
      return c.op === "lt" ? l < r : c.op === "le" ? l <= r : c.op === "gt" ? l > r : l >= r;
    }
  }
}
