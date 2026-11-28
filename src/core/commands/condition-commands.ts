import { produce } from "immer";
import {
  PROP_RULE_LIMIT,
  conditionHolder,
  conditionTargetLabel,
  locateNodeInProject,
  ruleTargetOf,
  scaffoldRuleTarget,
  type PropRules,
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
import { commitScaffold, setScaffoldPart } from "./screen-commands";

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
    if (candidate.propElse) target.propElse = candidate.propElse;
    else delete target.propElse;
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
  return editConditions(doc, nodeId, (n) => `Add rule to ${labelOf(doc, n, path)}`, (n) => {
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
    (n) => `Edit rule of ${labelOf(doc, n, path)}`,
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
  return editConditions(doc, nodeId, (n) => `Remove rule of ${labelOf(doc, n, path)}`, (n) => {
    const rules = n.propRules?.[path];
    if (!rules?.[index]) return "That rule does not exist";
    const rest = rules.filter((_, i) => i !== index);
    const { [path]: _gone, ...others } = n.propRules ?? {};
    void _gone;
    n.propRules = rest.length > 0 ? { ...others, [path]: rest } : others;
    return null;
  });
}

/** Sets (or clears with `undefined`) the explicit value used when no rule of `path` matches. */
export function setPropElse(doc: ProjectDocument, nodeId: string, path: string, value: unknown | undefined): CommandResult {
  return editConditions(doc, nodeId, (n) => `Set else of ${labelOf(doc, n, path)}`, (n) => {
    const { [path]: _gone, ...others } = n.propElse ?? {};
    void _gone;
    if (value === undefined) n.propElse = others;
    else n.propElse = { ...others, [path]: { value: structuredClone(value) } };
    return null;
  }, `prop-else:${nodeId}:${path}`);
}

/** Moves a rule up (`-1`) or down (`1`) among its siblings. */
export function movePropRule(doc: ProjectDocument, nodeId: string, path: string, index: number, delta: -1 | 1): CommandResult {
  return editConditions(doc, nodeId, (n) => `Reorder rules of ${labelOf(doc, n, path)}`, (n) => {
    const rules = [...(n.propRules?.[path] ?? [])];
    const to = index + delta;
    if (!rules[index] || to < 0 || to >= rules.length) return "That rule cannot move further";
    [rules[index], rules[to]] = [rules[to], rules[index]];
    n.propRules = { ...n.propRules, [path]: rules };
    return null;
  });
}

function labelOf(doc: ProjectDocument, node: WidgetNode, path: string): string {
  const target = ruleTargetOf(doc, node, path);
  return (typeof target === "string" ? path : target.label).toLowerCase();
}

/** Back to a fixed value: removes every rule of `path`. */
export function clearPropRules(doc: ProjectDocument, nodeId: string, path: string): CommandResult {
  return editConditions(doc, nodeId, (n) => `Use a fixed ${labelOf(doc, n, path)}`, (n) => {
    const { [path]: _gone, ...others } = n.propRules ?? {};
    void _gone;
    n.propRules = others;
    return null;
  });
}

/* ------------------------------------------------- conditional values on the screen chrome */

/** Applies `change` to a copy of the scaffold's rules and stores the result through the same checks as any scaffold edit. */
function editScaffoldRules(doc: ProjectDocument, screenId: string, label: (target: string) => string, path: string, change: (rules: PropRules) => string | null, coalesceKey?: string): CommandResult {
  const screen = doc.screens.find((s) => s.id === screenId);
  if (!screen) return fail("not-found", `Screen ${screenId} not found`);
  const target = scaffoldRuleTarget(path);
  if (typeof target === "string") return fail("invalid-props", target);
  const rules = structuredClone(screen.scaffold?.propRules ?? {}) as PropRules;
  const problem = change(rules);
  if (problem) return fail("invalid-props", problem);
  const merged: Record<string, unknown> = { ...(screen.scaffold ?? {}) };
  if (Object.keys(rules).length > 0) merged.propRules = rules;
  else delete merged.propRules;
  return commitScaffold(doc, screenId, merged, label(target.label.toLowerCase()), coalesceKey);
}

/** Adds a rule at the end of a chrome field's rules (`appBar.actions.0.color`, `backgroundColor`...); the first matching rule wins. */
export function addScaffoldRule(doc: ProjectDocument, screenId: string, path: string, rule: PropRule): CommandResult {
  return editScaffoldRules(doc, screenId, (l) => `Add rule to ${l}`, path, (rules) => {
    const list = rules[path] ?? [];
    if (list.length >= PROP_RULE_LIMIT) return `At most ${PROP_RULE_LIMIT} rules per property`;
    rules[path] = [...list, structuredClone(rule)];
    return null;
  });
}

export function updateScaffoldRule(doc: ProjectDocument, screenId: string, path: string, index: number, patch: { when?: Condition; value?: unknown }): CommandResult {
  return editScaffoldRules(
    doc,
    screenId,
    (l) => `Edit rule of ${l}`,
    path,
    (rules) => {
      const list = rules[path];
      if (!list?.[index]) return "That rule does not exist";
      rules[path] = list.map((r, i) => (i === index ? { when: patch.when ? structuredClone(patch.when) : r.when, value: "value" in patch ? structuredClone(patch.value) : r.value } : r));
      return null;
    },
    `scaffold-rule:${screenId}:${path}:${index}`,
  );
}

export function removeScaffoldRule(doc: ProjectDocument, screenId: string, path: string, index: number): CommandResult {
  return editScaffoldRules(doc, screenId, (l) => `Remove rule of ${l}`, path, (rules) => {
    const list = rules[path];
    if (!list?.[index]) return "That rule does not exist";
    const rest = list.filter((_, i) => i !== index);
    if (rest.length > 0) rules[path] = rest;
    else delete rules[path];
    return null;
  });
}

/** Sets (or clears with `undefined`) the explicit else value of a chrome field. */
export function setScaffoldPropElse(doc: ProjectDocument, screenId: string, path: string, value: unknown | undefined): CommandResult {
  const screen = doc.screens.find((s) => s.id === screenId);
  if (!screen) return fail("not-found", `Screen ${screenId} not found`);
  const target = scaffoldRuleTarget(path);
  if (typeof target === "string") return fail("invalid-props", target);
  const elseMap = { ...(screen.scaffold?.propElse ?? {}) };
  if (value === undefined) delete elseMap[path];
  else elseMap[path] = { value: structuredClone(value) };
  const merged: Record<string, unknown> = { ...(screen.scaffold ?? {}) };
  if (Object.keys(elseMap).length > 0) merged.propElse = elseMap;
  else delete merged.propElse;
  return commitScaffold(doc, screenId, merged, `Set else of ${target.label.toLowerCase()}`, `scaffold-else:${screenId}:${path}`);
}

export function moveScaffoldRule(doc: ProjectDocument, screenId: string, path: string, index: number, delta: -1 | 1): CommandResult {
  return editScaffoldRules(doc, screenId, (l) => `Reorder rules of ${l}`, path, (rules) => {
    const list = [...(rules[path] ?? [])];
    const to = index + delta;
    if (!list[index] || to < 0 || to >= list.length) return "That rule cannot move further";
    [list[index], list[to]] = [list[to], list[index]];
    rules[path] = list;
    return null;
  });
}

/** Back to a fixed value: removes every rule of a chrome field. */
export function clearScaffoldRules(doc: ProjectDocument, screenId: string, path: string): CommandResult {
  return editScaffoldRules(doc, screenId, (l) => `Use a fixed ${l}`, path, (rules) => {
    delete rules[path];
    return null;
  });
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
