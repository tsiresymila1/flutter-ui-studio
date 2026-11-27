import { produce } from "immer";
import {
  collectNodeIds,
  customWidgetNodeProblems,
  builtinSlotProblems,
  isBuiltinSlotType,
  findComponentCycle,
  getComponent,
  getPathValue,
  getPlacementError,
  isDescendantOrSelf,
  listInstances,
  locateNodeInProject,
  nodeReferences,
  projectVariableError,
  pruneRules,
  reindexRules,
  ruleTargetOf,
  ruleValueError,
  subtreeFlowError,
  subtreeVariableError,
  propsSchemas,
  regenerateIds,
  defaultSlotChildren,
  placementErrorInProject,
  slotContents,
  slotNodeIds,
  type ComponentDefinition,
  validateInstance,
  validateSubtree,
  walkNodes,
  type NodeEditorMeta,
  type ProjectDocument,
  type WidgetNode,
} from "@/core/document";
import { fail, succeed, type CommandResult } from "./result";

function nodeLabel(node: WidgetNode): string {
  return node.editor?.name ?? (node.type === "Unsupported" ? node.originalType : node.type);
}

function allIds(doc: ProjectDocument): Set<string> {
  const ids = new Set<string>([doc.id]);
  doc.theme.colors.forEach((t) => ids.add(t.id));
  doc.theme.textStyles.forEach((t) => ids.add(t.id));
  doc.assets.forEach((a) => ids.add(a.id));
  doc.screens.forEach((s) => {
    ids.add(s.id);
    collectNodeIds(s.root).forEach((i) => ids.add(i));
  });
  doc.components.forEach((c) => {
    ids.add(c.id);
    collectNodeIds(c.root).forEach((i) => ids.add(i));
  });
  return ids;
}

/** Checks that every token/asset referenced by `node` exists in `doc`. */
export function referenceError(doc: ProjectDocument, node: WidgetNode): string | null {
  const slotProblem = builtinSlotProblems(node)[0];
  if (slotProblem) return slotProblem;
  if (node.type === "CustomWidget") {
    const problem = customWidgetNodeProblems(doc, node)[0];
    if (problem) return problem;
  }
  if (node.type === "ComponentInstance") {
    const issues: { path: string; message: string }[] = [];
    validateInstance(doc, node, "node", issues);
    if (issues.length > 0) return issues[0].message;
  }
  const refs = nodeReferences(node);
  const colors = new Set(doc.theme.colors.map((t) => t.id));
  const styles = new Set(doc.theme.textStyles.map((t) => t.id));
  const assets = new Set(doc.assets.map((a) => a.id));
  const screens = new Set(doc.screens.map((s) => s.id));
  for (const id of refs.colorTokenIds) if (!colors.has(id)) return `unknown color token "${id}"`;
  for (const id of refs.textStyleTokenIds) if (!styles.has(id)) return `unknown text style token "${id}"`;
  for (const id of refs.assetIds) if (!assets.has(id)) return `unknown asset "${id}"`;
  for (const id of refs.screenIds) if (!screens.has(id)) return `action navigates to unknown screen "${id}"`;
  return null;
}

function subtreeReferenceError(doc: ProjectDocument, node: WidgetNode): string | null {
  const own = referenceError(doc, node);
  if (own) return own;
  for (const child of node.children) {
    const err = subtreeReferenceError(doc, child);
    if (err) return err;
  }
  return null;
}

/** A message when the document now contains a component that (transitively) contains itself. */
export function cycleError(doc: ProjectDocument): string | null {
  const cycle = findComponentCycle(doc);
  if (!cycle) return null;
  const names = cycle.map((id) => getComponent(doc, id)?.name ?? id);
  return `A component cannot contain itself (${names.join(" → ")})`;
}

/** Drops parameters targeting any of `removedNodeIds` from a component, plus the matching overrides everywhere. */
function pruneExposures(draft: ProjectDocument, componentId: string, removedNodeIds: ReadonlySet<string>): void {
  const component = draft.components.find((c) => c.id === componentId);
  if (!component) return;
  const dropped = component.exposedProps.filter((e) => removedNodeIds.has(e.target.nodeId)).map((e) => e.key);
  if (dropped.length === 0) return;
  component.exposedProps = component.exposedProps.filter((e) => !dropped.includes(e.key));
  component.variants?.forEach((v) => dropped.forEach((key) => void delete v.values[key]));
  const scrub = (root: WidgetNode) =>
    walkNodes(root, (n) => {
      if (n.type === "ComponentInstance" && n.props.componentId === componentId) {
        for (const key of dropped) delete n.props.overrides[key];
      }
    });
  draft.screens.forEach((s) => scrub(s.root));
  draft.components.forEach((c) => scrub(c.root));
}

/** Children of an instance fill its component's content slot; whether one more fits depends on that component. */
function instanceSlotError(doc: ProjectDocument, parent: WidgetNode, childType: string, existing: number): string | null {
  return parent.type === "ComponentInstance" || parent.type === "SlotContent" || parent.type === "CustomWidget" || isBuiltinSlotType(parent.type) ? placementErrorInProject(doc, parent, childType, existing) : null;
}

/** Instances that hold widgets in the given slot nodes of `component` (these widgets would be orphaned if the slot went away). */
function instancesFillingSlots(doc: ProjectDocument, component: ComponentDefinition, nodeIds: ReadonlySet<string>): number {
  const keys = new Set((component.slots ?? []).filter((s) => nodeIds.has(s.nodeId)).map((s) => s.key));
  const defaultGone = component.slotNodeId !== undefined && nodeIds.has(component.slotNodeId);
  return listInstances(doc, component.id).filter((ref) => {
    const inst = locateNodeInProject(doc, ref.nodeId)?.node;
    if (!inst) return false;
    return (defaultGone && defaultSlotChildren(inst).length > 0) || slotContents(inst).some((c) => keys.has(c.props.slot) && c.children.length > 0);
  }).length;
}

export type InsertNodeArgs = { parentId: string; node: WidgetNode; index?: number };

export function insertNode(doc: ProjectDocument, { parentId, node, index }: InsertNodeArgs): CommandResult {
  const parentLoc = locateNodeInProject(doc, parentId);
  if (!parentLoc) return fail("not-found", `Parent ${parentId} not found`);
  const placement = getPlacementError(parentLoc.node, node.type === "Unsupported" ? node.originalType : node.type, parentLoc.node.children.length);
  if (placement) return fail("invalid-placement", placement);
  const slotProblem = instanceSlotError(doc, parentLoc.node, node.type === "Unsupported" ? node.originalType : node.type, parentLoc.node.children.length);
  if (slotProblem) return fail("invalid-placement", slotProblem);
  const problems = validateSubtree(node, parentLoc.node);
  if (problems.length > 0) return fail("invalid-props", problems[0]);
  const taken = allIds(doc);
  if (collectNodeIds(node).some((id) => taken.has(id))) return fail("duplicate-id", "Inserted node IDs must be unique in the project");
  const refErr = subtreeReferenceError(doc, node);
  if (refErr) return fail("invalid-reference", refErr);
  const variableErr = subtreeVariableError(doc, node, parentLoc.owner.kind === "screen" ? { screenId: parentLoc.owner.id } : { componentId: parentLoc.owner.id });
  if (variableErr) return fail("invalid-reference", variableErr);
  const flowErr = subtreeFlowError(doc, node, parentLoc.owner.kind === "screen" ? { screenId: parentLoc.owner.id } : { componentId: parentLoc.owner.id });
  if (flowErr) return fail("invalid-props", flowErr);

  const next = produce(doc, (draft) => {
    const loc = locateNodeInProject(draft, parentId);
    if (!loc) return;
    const at = index === undefined ? loc.node.children.length : Math.max(0, Math.min(index, loc.node.children.length));
    loc.node.children.splice(at, 0, node);
  });
  const cycle = cycleError(next);
  if (cycle) return fail("cycle", cycle);
  return succeed(next, { label: `Add ${nodeLabel(node)}`, selectNodeId: node.id });
}

export function setNodeProps(doc: ProjectDocument, nodeId: string, props: unknown, coalesceKey?: string): CommandResult {
  const loc = locateNodeInProject(doc, nodeId);
  if (!loc) return fail("not-found", `Node ${nodeId} not found`);
  const node = loc.node;
  if (node.type === "Unsupported") return fail("invalid-props", "Unsupported widgets cannot be edited");
  const parsed = propsSchemas[node.type].safeParse(props);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue.path.length ? `${issue.path.join(".")}: ` : "";
    return fail("invalid-props", `${where}${issue.message}`);
  }
  const refErr = referenceError(doc, { ...node, props: parsed.data } as WidgetNode);
  if (refErr) return fail("invalid-reference", refErr);
  const variableErr = subtreeVariableError(doc, { ...node, props: parsed.data, children: [] } as WidgetNode, loc.owner.kind === "screen" ? { screenId: loc.owner.id } : { componentId: loc.owner.id });
  if (variableErr) return fail("invalid-reference", variableErr);
  const flowErr = subtreeFlowError(doc, { ...node, props: parsed.data, children: [] } as WidgetNode, loc.owner.kind === "screen" ? { screenId: loc.owner.id } : { componentId: loc.owner.id });
  if (flowErr) return fail("invalid-props", flowErr);
  if (loc.owner.kind === "component") {
    const component = getComponent(doc, loc.owner.id);
    const orphaned = component?.exposedProps.find(
      (e) => e.target.nodeId === nodeId && getPathValue(parsed.data, e.target.prop) === undefined,
    );
    if (orphaned) return fail("exposed-prop", `"${orphaned.label}" is a component parameter; remove the parameter before clearing this property`);
    const roleValued = component?.exposedProps.find((e) => {
      const v = e.target.nodeId === nodeId ? getPathValue(parsed.data, e.target.prop) : undefined;
      return typeof v === "object" && v !== null && "role" in v;
    });
    if (roleValued) return fail("exposed-prop", `"${roleValued.label}" is a component parameter and its default must be a constant color; use a custom color or token instead of a theme role`);
  }

  // Conditional values follow their list items (a removed shadow takes its rules along) and go when what they set no longer fits.
  let rules = node.propRules;
  if (rules && node.type !== "ComponentInstance" && node.type !== "CustomWidget") {
    const after = { ...node, props: parsed.data } as WidgetNode;
    rules = pruneRules(reindexRules(rules, node.props, parsed.data), (path, rule) => (typeof ruleTargetOf(doc, after, path) === "string" ? "gone" : ruleValueError(doc, after, path, rule.value)));
  }
  const next = produce(doc, (draft) => {
    const target = locateNodeInProject(draft, nodeId);
    if (!target || target.node.type === "Unsupported") return;
    (target.node as { props: unknown }).props = parsed.data;
    if (rules !== undefined) {
      if (Object.keys(rules).length > 0) target.node.propRules = rules;
      else delete target.node.propRules;
    }
  });
  return succeed(next, { label: `Edit ${nodeLabel(node)}`, coalesceKey });
}

function setAtPath(target: Record<string, unknown>, path: string[], value: unknown): void {
  const [head, ...rest] = path;
  if (rest.length === 0) {
    if (value === undefined) delete target[head];
    else target[head] = value;
    return;
  }
  const child = target[head];
  const obj: Record<string, unknown> =
    typeof child === "object" && child !== null && !Array.isArray(child) ? { ...(child as Record<string, unknown>) } : {};
  setAtPath(obj, rest, value);
  if (Object.keys(obj).length === 0) delete target[head];
  else target[head] = obj;
}

/** Sets (or, with `undefined`, clears) one dotted-path prop; the whole props object is re-validated. */
export function setNodeProp(doc: ProjectDocument, nodeId: string, path: string, value: unknown): CommandResult {
  const loc = locateNodeInProject(doc, nodeId);
  if (!loc) return fail("not-found", `Node ${nodeId} not found`);
  if (loc.node.type === "Unsupported") return fail("invalid-props", "Unsupported widgets cannot be edited");
  const copy = structuredClone(loc.node.props) as Record<string, unknown>;
  setAtPath(copy, path.split("."), value);
  return setNodeProps(doc, nodeId, copy, `prop:${nodeId}:${path}`);
}

export function updateNodeEditor(doc: ProjectDocument, nodeId: string, patch: Partial<NodeEditorMeta>): CommandResult {
  const loc = locateNodeInProject(doc, nodeId);
  if (!loc) return fail("not-found", `Node ${nodeId} not found`);
  const merged: NodeEditorMeta = { ...loc.node.editor, ...patch };
  const cleaned: NodeEditorMeta = {};
  if (merged.name && merged.name.trim() !== "") cleaned.name = merged.name;
  if (merged.locked) cleaned.locked = true;
  if (merged.hidden) cleaned.hidden = true;
  const next = produce(doc, (draft) => {
    const target = locateNodeInProject(draft, nodeId);
    if (!target) return;
    if (Object.keys(cleaned).length === 0) delete target.node.editor;
    else target.node.editor = cleaned;
  });
  const label = patch.name !== undefined ? "Rename layer" : patch.hidden !== undefined ? (patch.hidden ? "Hide layer" : "Show layer") : patch.locked ? "Lock layer" : "Unlock layer";
  return succeed(next, { label, coalesceKey: patch.name !== undefined ? `rename:${nodeId}` : undefined });
}

export function deleteNode(doc: ProjectDocument, nodeId: string): CommandResult {
  const loc = locateNodeInProject(doc, nodeId);
  if (!loc) return fail("not-found", `Node ${nodeId} not found`);
  if (!loc.parent) return fail("root-protected", "A root widget cannot be deleted; delete the screen or component instead");
  const parentId = loc.parent.id;
  // Parameters pointing into the deleted subtree go with it (and so do their instance overrides).
  const removedIds = new Set<string>();
  walkNodes(loc.node, (n) => void removedIds.add(n.id));
  if (loc.owner.kind === "component") {
    const component = getComponent(doc, loc.owner.id);
    if (component && slotNodeIds(component).some((id) => removedIds.has(id))) {
      const filled = instancesFillingSlots(doc, component, removedIds);
      if (filled > 0) return fail("in-use", `This widget is a content slot of "${component.name}", and ${filled} instance${filled === 1 ? " has" : "s have"} content in it. Empty those instances first.`);
    }
  }
  const next = produce(doc, (draft) => {
    const target = locateNodeInProject(draft, nodeId);
    if (target?.parent) target.parent.children.splice(target.index, 1);
    if (target?.owner.kind === "component") {
      pruneExposures(draft, target.owner.id, removedIds);
      const owner = draft.components.find((c) => c.id === target.owner.id);
      if (owner?.slotNodeId && removedIds.has(owner.slotNodeId)) delete owner.slotNodeId;
      if (owner?.slots?.some((s) => removedIds.has(s.nodeId))) {
        const gone = new Set(owner.slots.filter((s) => removedIds.has(s.nodeId)).map((s) => s.key));
        owner.slots = owner.slots.filter((s) => !gone.has(s.key));
        if (owner.slots.length === 0) delete owner.slots;
        // Their (empty) content blocks are not needed any more.
        const clean = (root: WidgetNode) =>
          walkNodes(root, (n) => {
            if (n.type === "ComponentInstance" && n.props.componentId === owner.id) n.children = n.children.filter((c) => !(c.type === "SlotContent" && gone.has(c.props.slot)));
          });
        draft.screens.forEach((s) => clean(s.root));
        draft.components.forEach((c) => clean(c.root));
      }
    }
  });
  return succeed(next, { label: `Delete ${nodeLabel(loc.node)}`, selectNodeId: parentId });
}

export function duplicateNode(doc: ProjectDocument, nodeId: string): CommandResult {
  const loc = locateNodeInProject(doc, nodeId);
  if (!loc) return fail("not-found", `Node ${nodeId} not found`);
  if (!loc.parent) return fail("root-protected", "A screen root cannot be duplicated");
  const placement = getPlacementError(loc.parent, loc.node.type === "Unsupported" ? loc.node.originalType : loc.node.type, loc.parent.children.length);
  if (placement) return fail("invalid-placement", placement);
  const slotProblem = instanceSlotError(doc, loc.parent, loc.node.type === "Unsupported" ? loc.node.originalType : loc.node.type, loc.parent.children.length);
  if (slotProblem) return fail("invalid-placement", slotProblem);
  const copy = regenerateIds(loc.node);
  const next = produce(doc, (draft) => {
    const target = locateNodeInProject(draft, nodeId);
    if (target?.parent) target.parent.children.splice(target.index + 1, 0, copy);
  });
  return succeed(next, { label: `Duplicate ${nodeLabel(loc.node)}`, selectNodeId: copy.id });
}

export type MoveNodeArgs = { nodeId: string; newParentId: string; index: number };

/** Moves/reorders a node. `index` is the position among the new parent's children *after* removal. */
export function moveNode(doc: ProjectDocument, { nodeId, newParentId, index }: MoveNodeArgs): CommandResult {
  const loc = locateNodeInProject(doc, nodeId);
  if (!loc) return fail("not-found", `Node ${nodeId} not found`);
  if (!loc.parent) return fail("root-protected", "A screen root cannot be moved");
  const parentLoc = locateNodeInProject(doc, newParentId);
  if (!parentLoc) return fail("not-found", `Parent ${newParentId} not found`);
  if (isDescendantOrSelf(loc.node, nodeId, newParentId)) return fail("cycle", "A node cannot be moved into itself or its descendants");
  if (loc.owner.kind === "component" && !(parentLoc.owner.kind === "component" && parentLoc.owner.id === loc.owner.id)) {
    const component = getComponent(doc, loc.owner.id);
    const ids = new Set<string>();
    walkNodes(loc.node, (n) => void ids.add(n.id));
    const exposed = component?.exposedProps.find((e) => ids.has(e.target.nodeId));
    if (exposed) return fail("exposed-prop", `"${exposed.label}" is a component parameter on this widget; remove the parameter before moving it out of the component`);
    if (component && slotNodeIds(component).some((id) => ids.has(id))) return fail("exposed-prop", "This widget is the component's content slot; remove the slot before moving it out of the component");
  }
  const sameParent = loc.parent.id === newParentId;
  const existing = parentLoc.node.children.length - (sameParent ? 1 : 0);
  const placement = getPlacementError(parentLoc.node, loc.node.type === "Unsupported" ? loc.node.originalType : loc.node.type, existing);
  if (placement) return fail("invalid-placement", placement);
  const slotProblem = instanceSlotError(doc, parentLoc.node, loc.node.type === "Unsupported" ? loc.node.originalType : loc.node.type, existing);
  if (slotProblem) return fail("invalid-placement", slotProblem);

  const next = produce(doc, (draft) => {
    const source = locateNodeInProject(draft, nodeId);
    if (!source?.parent) return;
    const [moved] = source.parent.children.splice(source.index, 1);
    const dest = locateNodeInProject(draft, newParentId);
    if (!dest) return;
    const at = Math.max(0, Math.min(index, dest.node.children.length));
    dest.node.children.splice(at, 0, moved);
  });
  const cycle = cycleError(next);
  if (cycle) return fail("cycle", cycle);
  const variableErr = projectVariableError(next);
  if (variableErr) return fail("invalid-reference", variableErr);
  return succeed(next, { label: `Move ${nodeLabel(loc.node)}`, selectNodeId: nodeId });
}

/** Moves a node one step within its parent (`-1` up, `+1` down). No-op error at the edges. */
export function moveNodeBy(doc: ProjectDocument, nodeId: string, delta: -1 | 1): CommandResult {
  const loc = locateNodeInProject(doc, nodeId);
  if (!loc) return fail("not-found", `Node ${nodeId} not found`);
  if (!loc.parent) return fail("root-protected", "A screen root cannot be moved");
  const target = loc.index + delta;
  if (target < 0 || target >= loc.parent.children.length) return fail("invalid-placement", "Already at the edge");
  return moveNode(doc, { nodeId, newParentId: loc.parent.id, index: target });
}
