import { propsSchemas, type WidgetType } from "./props";
import { findProperty, isExposableControl } from "./registry";
import { findNode, walkNodes } from "./tree";
import type { ComponentDefinition, ExposedProp, ProjectDocument, WidgetNode } from "./types";

/** Separator between an instance id and an inner node id in expanded (render-only) trees. */
export const INSTANCE_ID_SEPARATOR = "::";

/** The id a user can actually select for a node of an expanded tree: the outermost instance, or the node itself. */
export function selectableNodeId(expandedId: string): string {
  const at = expandedId.indexOf(INSTANCE_ID_SEPARATOR);
  return at === -1 ? expandedId : expandedId.slice(0, at);
}

export function getComponent(doc: Pick<ProjectDocument, "components">, id: string): ComponentDefinition | null {
  return doc.components.find((c) => c.id === id) ?? null;
}

/* ----------------------------------------------------------- dotted paths */

export function getPathValue(source: unknown, path: string): unknown {
  let cur: unknown = source;
  for (const key of path.split(".")) {
    if (typeof cur !== "object" || cur === null || Array.isArray(cur)) return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

/** Returns a deep copy of `source` with `path` set (or removed when `value` is `undefined`). Empty parents are pruned. */
export function setPathValue(source: Record<string, unknown>, path: string, value: unknown): Record<string, unknown> {
  const copy = structuredClone(source);
  const set = (target: Record<string, unknown>, keys: string[]): void => {
    const [head, ...rest] = keys;
    if (rest.length === 0) {
      if (value === undefined) delete target[head];
      else target[head] = value;
      return;
    }
    const child = target[head];
    const obj: Record<string, unknown> =
      typeof child === "object" && child !== null && !Array.isArray(child) ? (child as Record<string, unknown>) : {};
    set(obj, rest);
    if (Object.keys(obj).length === 0) delete target[head];
    else target[head] = obj;
  };
  set(copy, path.split("."));
  return copy;
}

/* ------------------------------------------------------- exposed prop rules */

export const EXPOSED_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;

function propsOf(node: WidgetNode): Record<string, unknown> {
  return (node.type === "Unsupported" ? {} : node.props) as Record<string, unknown>;
}

/** Why `path` of `node` cannot become a component parameter, or `null` if it can. */
export function exposablePropError(node: WidgetNode, path: string): string | null {
  if (node.type === "Unsupported") return "Unsupported widgets cannot expose parameters";
  if (node.type === "ComponentInstance") return "Parameters of a nested component are not re-exposable; expose a property of a regular widget";
  const descriptor = findProperty(node.type as WidgetType, path);
  if (!descriptor) return `"${path}" is not an editable property of ${node.type}`;
  if (!isExposableControl(descriptor.control)) return `${descriptor.label} cannot be a parameter (only text, number, boolean, color, size and spacing properties can)`;
  const current = getPathValue(propsOf(node), path);
  if (current === undefined) return `Set ${descriptor.label.toLowerCase()} on the widget before exposing it`;
  if (typeof current === "object" && current !== null && "role" in current) return `${descriptor.label} follows a theme color role; parameter defaults must be constant, so use a custom color or token`;
  return null;
}

/** Validates an override value by re-validating the target widget's whole props with the value applied. */
export function overrideValueError(node: WidgetNode, path: string, value: unknown): string | null {
  if (node.type === "Unsupported" || node.type === "ComponentInstance") return "Target cannot be overridden";
  const next = setPathValue(propsOf(node), path, value);
  const parsed = propsSchemas[node.type].safeParse(next);
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  return `${issue.path.length ? `${issue.path.join(".")}: ` : ""}${issue.message}`;
}

export type ResolvedExposure =
  | { ok: true; node: WidgetNode; descriptor: NonNullable<ReturnType<typeof findProperty>>; current: unknown }
  | { ok: false; message: string };

export function resolveExposure(component: ComponentDefinition, exposed: ExposedProp): ResolvedExposure {
  const node = findNode(component.root, exposed.target.nodeId);
  if (!node) return { ok: false, message: `target node "${exposed.target.nodeId}" does not exist in component "${component.name}"` };
  const error = exposablePropError(node, exposed.target.prop);
  if (error) return { ok: false, message: error };
  const descriptor = findProperty(node.type as WidgetType, exposed.target.prop);
  if (!descriptor) return { ok: false, message: `unknown property "${exposed.target.prop}"` };
  return { ok: true, node, descriptor, current: getPathValue(propsOf(node), exposed.target.prop) };
}

/* ------------------------------------------------------------ dependencies */

export function componentIdsUsedBy(root: WidgetNode): Set<string> {
  const ids = new Set<string>();
  walkNodes(root, (n) => {
    if (n.type === "ComponentInstance") ids.add(n.props.componentId);
  });
  return ids;
}

/** Direct component → component edges ("contains an instance of"). */
export function componentGraph(doc: ProjectDocument): Map<string, Set<string>> {
  return new Map(doc.components.map((c) => [c.id, componentIdsUsedBy(c.root)]));
}

/** First cycle found as a list of component ids (`[a, b, a]`), or `null`. */
export function findComponentCycle(doc: ProjectDocument): string[] | null {
  const graph = componentGraph(doc);
  const state = new Map<string, 1 | 2>();
  const stack: string[] = [];
  const visit = (id: string): string[] | null => {
    state.set(id, 1);
    stack.push(id);
    for (const next of graph.get(id) ?? []) {
      if (!graph.has(next)) continue;
      if (state.get(next) === 1) return [...stack.slice(stack.indexOf(next)), next];
      if (!state.has(next)) {
        const found = visit(next);
        if (found) return found;
      }
    }
    stack.pop();
    state.set(id, 2);
    return null;
  };
  for (const id of graph.keys()) {
    if (!state.has(id)) {
      const found = visit(id);
      if (found) return found;
    }
  }
  return null;
}

export type InstanceRef = { nodeId: string; owner: { kind: "screen" | "component"; id: string } };

export function listInstances(doc: ProjectDocument, componentId: string): InstanceRef[] {
  const out: InstanceRef[] = [];
  const scan = (root: WidgetNode, owner: InstanceRef["owner"]) =>
    walkNodes(root, (n) => {
      if (n.type === "ComponentInstance" && n.props.componentId === componentId) out.push({ nodeId: n.id, owner });
    });
  doc.screens.forEach((s) => scan(s.root, { kind: "screen", id: s.id }));
  doc.components.forEach((c) => scan(c.root, { kind: "component", id: c.id }));
  return out;
}

/* --------------------------------------------------------------- expansion */

const MAX_EXPANSION_DEPTH = 24;

/** Deep copy of the definition's root with the instance's valid overrides applied. Pure; never mutates `doc`. */
export function resolveInstanceRoot(component: ComponentDefinition, overrides: Record<string, unknown>): WidgetNode {
  const root = structuredClone(component.root);
  for (const exposed of component.exposedProps) {
    if (!(exposed.key in overrides)) continue;
    const target = findNode(root, exposed.target.nodeId);
    if (!target || target.type === "Unsupported" || target.type === "ComponentInstance") continue;
    const value = overrides[exposed.key];
    if (overrideValueError(target, exposed.target.prop, value) !== null) continue;
    (target as { props: unknown }).props = setPathValue(propsOf(target), exposed.target.prop, value);
  }
  return root;
}

function prefixIds(node: WidgetNode, prefix: string): WidgetNode {
  return { ...node, id: `${prefix}${INSTANCE_ID_SEPARATOR}${node.id}`, children: node.children.map((c) => prefixIds(c, prefix)) };
}

/**
 * Render/layout-only view of a tree where every component instance is replaced by its resolved definition.
 * Inner node ids are prefixed with the instance id (`inst::node`) so they never collide with document ids;
 * `selectableNodeId` maps them back to the instance. Returns `root` itself when it contains no resolvable instance.
 */
export function expandInstances(doc: Pick<ProjectDocument, "components">, root: WidgetNode, depth = 0): WidgetNode {
  if (root.type === "ComponentInstance") {
    const component = getComponent(doc, root.props.componentId);
    if (!component || depth >= MAX_EXPANSION_DEPTH) return root;
    let resolved = prefixIds(resolveInstanceRoot(component, root.props.overrides), root.id);
    if (root.editor?.hidden) resolved = { ...resolved, editor: { ...resolved.editor, hidden: true } };
    return expandInstances(doc, resolved, depth + 1);
  }
  let changed = false;
  const children = root.children.map((child) => {
    const next = expandInstances(doc, child, depth);
    if (next !== child) changed = true;
    return next;
  });
  return changed ? { ...root, children } : root;
}
