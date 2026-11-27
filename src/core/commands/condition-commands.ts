import { produce } from "immer";
import {
  PROP_RULE_LIMIT,
  conditionHolder,
  conditionTargetLabel,
  findProperty,
  locateNodeInProject,
  nodeConditionError,
  nodeReferences,
  nodeVariableUses,
  variableUseError,
  type Condition,
  type ElseMode,
  type PartVisibility,
  type ProjectDocument,
  type PropRule,
  type ScaffoldConditionTarget,
  type WidgetNode,
  type Visibility,
} from "@/core/document";
import { fail, succeed, type CommandResult } from "./result";
import { setScaffoldPart } from "./screen-commands";

const nodeLabel = (node: WidgetNode): string => node.editor?.name ?? (node.type === "Unsupported" ? node.originalType : node.type);

/** Applies `change` to a copy of the node's conditions and checks the result against the whole document. */
function editConditions(doc: ProjectDocument, nodeId: string, label: (node: WidgetNode) => string, change: (draft: WidgetNode) => string | null, coalesceKey?: string): CommandResult {
  const loc = locateNodeInProject(doc, nodeId);
  if (!loc) return fail("not-found", `Node ${nodeId} not found`);
  if (loc.node.type === "Unsupported") return fail("invalid-props", "Unsupported widgets cannot be edited");
  const owner = loc.owner.kind === "screen" ? { screenId: loc.owner.id } : { componentId: loc.owner.id };
  const candidate = structuredClone({ ...loc.node, children: [] }) as WidgetNode;
  const problem = change(candidate);
  if (problem) return fail("invalid-props", problem);
  if (candidate.propRules && Object.keys(candidate.propRules).length === 0) delete candidate.propRules;
  const conditionError = nodeConditionError(doc, candidate, owner);
  if (conditionError) return fail("invalid-props", conditionError);
  for (const use of nodeVariableUses(candidate)) {
    const error = variableUseError(doc, use, owner);
    if (error) return fail("invalid-reference", error);
  }
  const refs = nodeReferences(candidate);
  const missing = refs.colorTokenIds.find((id) => !doc.theme.colors.some((c) => c.id === id));
  if (missing) return fail("invalid-reference", `unknown color token "${missing}"`);
  const next = produce(doc, (draft) => {
    const target = locateNodeInProject(draft, nodeId)?.node;
    if (!target) return;
    if (candidate.visibleWhen) target.visibleWhen = candidate.visibleWhen;
    else delete target.visibleWhen;
    if (candidate.propRules) target.propRules = candidate.propRules;
    else delete target.propRules;
  });
  return succeed(next, { label: label(loc.node), coalesceKey });
}

/** Sets (or, with `undefined`, clears) the condition that decides whether the widget is shown. */
export function setNodeVisibility(doc: ProjectDocument, nodeId: string, visibility: Visibility | undefined, coalesceKey?: string): CommandResult {
  return editConditions(
    doc,
    nodeId,
    (n) => (visibility ? `Show ${nodeLabel(n)} conditionally` : `Always show ${nodeLabel(n)}`),
    (n) => {
      if (visibility) n.visibleWhen = structuredClone(visibility);
      else delete n.visibleWhen;
      return null;
    },
    coalesceKey ?? (visibility ? `visible:${nodeId}` : undefined),
  );
}

/** Changes only what happens while the condition is false. */
export function setVisibilityElse(doc: ProjectDocument, nodeId: string, mode: ElseMode): CommandResult {
  const loc = locateNodeInProject(doc, nodeId);
  if (!loc?.node.visibleWhen) return fail("not-found", "This widget has no visibility condition");
  return setNodeVisibility(doc, nodeId, { ...loc.node.visibleWhen, else: mode }, `visible-else:${nodeId}`);
}

/** Adds a rule at the end of `path`'s rules (the first matching rule wins, so order matters). */
export function addPropRule(doc: ProjectDocument, nodeId: string, path: string, rule: PropRule): CommandResult {
  return editConditions(doc, nodeId, (n) => `Add rule to ${labelOf(n, path)}`, (n) => {
    const rules = [...(n.propRules?.[path] ?? [])];
    if (rules.length >= PROP_RULE_LIMIT) return `At most ${PROP_RULE_LIMIT} rules per property`;
    n.propRules = { ...n.propRules, [path]: [...rules, structuredClone(rule)] };
    return null;
  });
}

/** Replaces the condition and/or the value of one rule. */
export function updatePropRule(doc: ProjectDocument, nodeId: string, path: string, index: number, patch: { when?: Condition; value?: unknown }): CommandResult {
  return editConditions(
    doc,
    nodeId,
    (n) => `Edit rule of ${labelOf(n, path)}`,
    (n) => {
      const rules = n.propRules?.[path];
      if (!rules?.[index]) return "That rule does not exist";
      const next = rules.map((r, i) => (i === index ? { when: patch.when ? structuredClone(patch.when) : r.when, value: "value" in patch ? structuredClone(patch.value) : r.value } : r));
      n.propRules = { ...n.propRules, [path]: next };
      return null;
    },
    `rule:${nodeId}:${path}:${index}`,
  );
}

/** Removes one rule (and the property's entry when it was the last one). */
export function removePropRule(doc: ProjectDocument, nodeId: string, path: string, index: number): CommandResult {
  return editConditions(doc, nodeId, (n) => `Remove rule of ${labelOf(n, path)}`, (n) => {
    const rules = n.propRules?.[path];
    if (!rules?.[index]) return "That rule does not exist";
    const rest = rules.filter((_, i) => i !== index);
    const { [path]: _gone, ...others } = n.propRules ?? {};
    void _gone;
    n.propRules = rest.length > 0 ? { ...others, [path]: rest } : others;
    return null;
  });
}

/** Moves a rule up (`-1`) or down (`1`) among its siblings. */
export function movePropRule(doc: ProjectDocument, nodeId: string, path: string, index: number, delta: -1 | 1): CommandResult {
  return editConditions(doc, nodeId, (n) => `Reorder rules of ${labelOf(n, path)}`, (n) => {
    const rules = [...(n.propRules?.[path] ?? [])];
    const to = index + delta;
    if (!rules[index] || to < 0 || to >= rules.length) return "That rule cannot move further";
    [rules[index], rules[to]] = [rules[to], rules[index]];
    n.propRules = { ...n.propRules, [path]: rules };
    return null;
  });
}

function labelOf(node: WidgetNode, path: string): string {
  return node.type === "Unsupported" ? path : (findProperty(node.type, path)?.label ?? path).toLowerCase();
}

/**
 * Sets (or, with `undefined`, clears) the condition of one piece of a screen's chrome: a whole part (app bar, drawer, end drawer,
 * floating button, bottom navigation, bottom app bar), the app bar title or back/menu button, a drawer header, or one action, tab or item.
 * The result goes through the same checks as any scaffold edit (schema, variable scope and types), so it is one undo step.
 */
export function setScaffoldVisibility(doc: ProjectDocument, screenId: string, target: ScaffoldConditionTarget, visibility: PartVisibility | undefined, coalesceKey?: string): CommandResult {
  const screen = doc.screens.find((s) => s.id === screenId);
  if (!screen) return fail("not-found", `Screen ${screenId} not found`);
  const partValue = screen.scaffold?.[target.part];
  if (!partValue) return fail("not-found", `This screen has no ${conditionTargetLabel({ part: target.part }).toLowerCase()}`);
  const copy = structuredClone(partValue) as Record<string, unknown>;
  const at = conditionHolder({ [target.part]: copy }, target);
  if (!at) return fail("not-found", `${conditionTargetLabel(target)} does not exist`);
  if (visibility) at.holder[at.key] = structuredClone(visibility);
  else delete at.holder[at.key];
  const result = setScaffoldPart(doc, screenId, target.part, copy);
  if (!result.ok) return result;
  const label = conditionTargetLabel(target);
  const key = coalesceKey ?? (visibility ? `scaffold-visible:${screenId}:${JSON.stringify(target)}` : undefined);
  return succeed(result.doc, { ...result.meta, label: visibility ? `Show ${label.toLowerCase()} conditionally` : `Always show ${label.toLowerCase()}`, coalesceKey: key });
}
