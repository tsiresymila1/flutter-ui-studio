import { getComponent, overrideValueError, resolveExposure } from "./components";
import { customValueFits, getCustomWidget, type CustomPropValue, type CustomWidgetProp } from "./custom-widgets";
import type { Condition, Operand } from "./flow-model";
import { conditionProblems } from "./flows";
import { getWidgetDefinition, type PropertyControl } from "./registry";
import { controlTakesRules, resolveRulePath, type RuleTarget } from "./rules";
import type { UseOwner } from "./state";
import type { ProjectDocument, WidgetNode } from "./types";

/**
 * Conditional UI. Both features are stored on the node, next to `editor`, so the widget props stay untouched:
 * - `visibleWhen`: the widget is shown only while the condition holds; otherwise it is removed or keeps its space.
 * - `propRules`: per prop path, a list of `when <condition> → value` rules; the first match wins, the normal prop value is the default.
 * Conditions are the flow `Condition` over variables and literal values (read live in the generated Dart).
 */

export * from "./visibility";
export * from "./rules";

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

/** Where the values a node's rules change live: a widget's props, an instance's overrides (by parameter key), a custom widget's values. */
export function ruleContainerOf(node: WidgetNode): Record<string, unknown> {
  if (node.type === "Unsupported" || node.type === "SlotContent") return {};
  if (node.type === "ComponentInstance") return node.props.overrides;
  if (node.type === "CustomWidget") return node.props.values;
  return node.props as Record<string, unknown>;
}

/** The node with `container` as the place its rules write to (the inverse of `ruleContainerOf`). */
export function withRuleContainer(node: WidgetNode, container: Record<string, unknown>): WidgetNode {
  if (node.type === "Unsupported" || node.type === "SlotContent") return node;
  if (node.type === "ComponentInstance") return { ...node, props: { ...node.props, overrides: container } };
  if (node.type === "CustomWidget") return { ...node, props: { ...node.props, values: container as Record<string, CustomPropValue> } };
  return { ...node, props: container } as WidgetNode;
}

const CUSTOM_CONTROL: Record<Exclude<CustomWidgetProp["type"], "widget">, PropertyControl> = {
  string: { kind: "text" },
  int: { kind: "number", integer: true, step: 1 },
  double: { kind: "number", step: 0.1 },
  bool: { kind: "boolean" },
  // A custom widget keeps its color as a plain hex string, so a rule edits it as text (#RRGGBB).
  color: { kind: "text" },
  asset: { kind: "asset" },
  action: { kind: "action", allow: "any" },
  select: { kind: "select", options: [] },
};

/** The editor control for one custom-widget prop (also used by the custom bottom bar inspector). */
export const customPropControl = (prop: CustomWidgetProp): PropertyControl =>
  prop.type === "select" ? { kind: "select", options: (prop.options ?? []).map((o) => ({ value: o.value, label: o.label ?? o.value })) } : prop.type === "widget" ? { kind: "text" } : CUSTOM_CONTROL[prop.type];

/** What `path` of `node` is (its control, whether it can be unset) or why it cannot change with conditions. */
export function ruleTargetOf(doc: Pick<ProjectDocument, "components" | "customWidgets" | "theme">, node: WidgetNode, path: string): RuleTarget | string {
  if (node.type === "Unsupported") return "Unsupported widgets cannot be edited";
  if (node.type === "SlotContent") return "Slot content is not a widget; put the condition on a widget inside it";
  if (node.type === "ComponentInstance") {
    const component = getComponent(doc, node.props.componentId);
    const exposed = component?.exposedProps.find((e) => e.key === path);
    if (!component || !exposed) return `"${path}" is not a parameter of this component`;
    const res = resolveExposure(component, exposed);
    if (!res.ok) return res.message;
    if (!controlTakesRules(res.descriptor.control)) return `${exposed.label} is an action: put the condition inside its flow with an If block`;
    return { label: exposed.label, control: res.descriptor.control, unset: false };
  }
  if (node.type === "CustomWidget") {
    const prop = getCustomWidget(doc as ProjectDocument, node.props.widgetId)?.props.find((p) => p.key === path);
    if (!prop) return `"${path}" is not a prop of this custom widget`;
    if (prop.type === "widget") return `${prop.label ?? prop.key} holds a widget: put the condition on the widget inside it`;
    return { label: prop.label ?? prop.key, control: customPropControl(prop), unset: false };
  }
  const target = resolveRulePath(getWidgetDefinition(node.type).properties, path);
  if (!target) return `"${path}" is not an editable property of ${node.type}`;
  if (!controlTakesRules(target.control)) return `${target.label} cannot change with conditions (actions run flows: use an If block; variable bindings and sample rows are not values)`;
  if (target.control.kind === "textStyleToken" && doc.theme.textStyles.length === 0) return "Add a text style to the theme first: a conditional text style picks one of them";
  return target;
}

/** Why `path` of `node` cannot change with conditions, or `null`. */
export function rulePropError(doc: Pick<ProjectDocument, "components" | "customWidgets" | "theme">, node: WidgetNode, path: string): string | null {
  const target = ruleTargetOf(doc, node, path);
  return typeof target === "string" ? target : null;
}

/** Whether a property can have rules (cheap check for the inspector). */
export const canHaveRules = (doc: Pick<ProjectDocument, "components" | "customWidgets" | "theme">, node: WidgetNode, path: string): boolean => rulePropError(doc, node, path) === null;

/** Why `value` is not valid for `path` of `node` (checked against the widget's own props schema, the parameter's target or the custom prop), or `null`. */
export function ruleValueError(doc: Pick<ProjectDocument, "components" | "customWidgets" | "theme">, node: WidgetNode, path: string, value: unknown): string | null {
  if (node.type === "ComponentInstance") {
    const component = getComponent(doc, node.props.componentId);
    const exposed = component?.exposedProps.find((e) => e.key === path);
    const res = component && exposed ? resolveExposure(component, exposed) : null;
    return res?.ok ? overrideValueError(res.node, exposed!.target.prop, value) : "That parameter does not exist";
  }
  if (node.type === "CustomWidget") {
    const prop = getCustomWidget(doc as ProjectDocument, node.props.widgetId)?.props.find((p) => p.key === path);
    return prop && customValueFits(prop, value) ? null : `That value does not fit ${prop?.label ?? path}`;
  }
  return overrideValueError(node, path, value);
}

/** The first problem of the conditions of `node` (visibility, then each rule), or `null`. */
export function nodeConditionError(doc: ProjectDocument, node: WidgetNode, owner: UseOwner): string | null {
  if (node.visibleWhen) {
    const nodeProblem = visibilityNodeError(node);
    if (nodeProblem) return `Visibility: ${nodeProblem}`;
    if (node.visibleWhen.else === "keepSpace" && !canKeepSpace(node)) return `Visibility: ${node.type} must stay a direct child of its parent, so it can only be removed (not kept as space)`;
    for (const [i, c] of [node.visibleWhen.when, ...(node.visibleWhen.elseIf ?? [])].entries()) {
      const problem = conditionProblems(doc, c, owner)[0];
      if (problem) return `Visibility${i > 0 ? ` else-if ${i}` : ""}: ${problem}`;
    }
  }
  for (const [path, rules] of Object.entries(node.propRules ?? {})) {
    const target = ruleTargetOf(doc, node, path);
    if (typeof target === "string") return target;
    for (const [i, rule] of rules.entries()) {
      const at = `${target.label} rule ${i + 1}`;
      const problem = conditionProblems(doc, rule.when, owner)[0];
      if (problem) return `${at}: ${problem}`;
      const valueProblem = ruleValueError(doc, node, path, rule.value);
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
