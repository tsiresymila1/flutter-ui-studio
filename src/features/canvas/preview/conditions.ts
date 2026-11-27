import { applyRules, evaluateCondition, ruleContainerOf, withRuleContainer, type ConditionEnv, type StateVariable, type WidgetNode } from "@/core/document";
import { interpolateState } from "./state-props";

/** Variables at their initial values: what the canvas knows (it has no run time). */
export function previewEnv(variables: readonly StateVariable[]): ConditionEnv {
  return { variable: (id) => variables.find((v) => v.id === id)?.initial, text: (text) => interpolateState(text, variables) };
}

/** What the canvas does with a widget whose visibility condition is false: leave it out, or keep its space. */
export type PreviewVisibility = "shown" | "remove" | "keepSpace";

export function previewVisibility(node: WidgetNode, variables: readonly StateVariable[]): PreviewVisibility {
  if (!node.visibleWhen) return "shown";
  return evaluateCondition(node.visibleWhen.when, previewEnv(variables)) ? "shown" : node.visibleWhen.else;
}

/** The node with its conditional values applied (the first matching rule of each path wins). Returns the same object when nothing changes. */
export function applyPropRules(node: WidgetNode, variables: readonly StateVariable[]): WidgetNode {
  if (!node.propRules || node.type === "Unsupported" || node.type === "SlotContent") return node;
  const env = previewEnv(variables);
  const container = ruleContainerOf(node);
  const next = applyRules(container, node.propRules, (c) => evaluateCondition(c, env));
  return next === container ? node : withRuleContainer(node, next);
}
