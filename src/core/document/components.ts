import { isBuiltinSlotType } from "./builtin-slots";
import { getPlacementError } from "./placement";
import { propsSchemas, type WidgetType } from "./props";
import { findProperty, isExposableControl } from "./registry";
import { findNode, locateNodeInProject, walkNodes } from "./tree";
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

const isIndex = (key: string): boolean => /^\d+$/.test(key);

/** Reads a dotted path (`style.fontSize`, `decoration.boxShadow.0.blurRadius`: list items by index) from plain JSON. */
export function getPathValue(source: unknown, path: string): unknown {
  let cur: unknown = source;
  for (const key of path.split(".")) {
    if (Array.isArray(cur)) {
      if (!isIndex(key)) return undefined;
      cur = cur[Number(key)];
    } else if (typeof cur === "object" && cur !== null) cur = (cur as Record<string, unknown>)[key];
    else return undefined;
  }
  return cur;
}

/** Returns a deep copy of `source` with `path` set (or removed when `value` is `undefined`). Empty parent objects are pruned. */
export function setPathValue(source: Record<string, unknown>, path: string, value: unknown): Record<string, unknown> {
  const copy = structuredClone(source);
  type Container = Record<string, unknown> | unknown[];
  const set = (target: Container, keys: string[]): void => {
    const [head, ...rest] = keys;
    const at: string | number = Array.isArray(target) ? Number(head) : head;
    const read = (): unknown => (target as Record<string | number, unknown>)[at];
    const write = (v: unknown): void => void ((target as Record<string | number, unknown>)[at] = v);
    if (rest.length === 0) {
      if (value === undefined) {
        if (Array.isArray(target)) target.splice(Number(head), 1);
        else delete (target as Record<string, unknown>)[head];
      } else write(value);
      return;
    }
    const child = read();
    const obj: Container = Array.isArray(child) ? child : typeof child === "object" && child !== null ? (child as Record<string, unknown>) : {};
    set(obj, rest);
    if (!Array.isArray(obj) && Object.keys(obj).length === 0) {
      if (Array.isArray(target)) target.splice(Number(head), 1);
      else delete (target as Record<string, unknown>)[head];
    } else write(obj);
  };
  set(copy, path.split("."));
  return copy;
}

/* ------------------------------------------------------- exposed prop rules */

export const EXPOSED_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;
/** Constructor names the generated component class already uses. */
export const RESERVED_PARAM_KEYS: ReadonlySet<string> = new Set(["key", "child", "children"]);

/** Why `key` cannot name a component parameter, or `null`. */
export function exposedKeyError(key: string): string | null {
  if (!EXPOSED_KEY_PATTERN.test(key)) return "Parameter names start with a letter and use only letters, digits and _";
  if (RESERVED_PARAM_KEYS.has(key)) return `"${key}" is reserved (the component class already has it)`;
  return null;
}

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

/* ---------------------------------------------------------------- variants */

export const getVariant = (component: ComponentDefinition, key: string | undefined) => (key === undefined ? undefined : component.variants?.find((v) => v.key === key));

/** The value an instance shows for a parameter before its own override: the variant's, else the definition's. */
export function baseParamValue(component: ComponentDefinition, variantKey: string | undefined, paramKey: string, definitionValue: unknown): unknown {
  const variant = getVariant(component, variantKey);
  return variant && paramKey in variant.values ? variant.values[paramKey] : definitionValue;
}

/** Why `key` cannot name a variant (it becomes a Dart named constructor), or `null`. */
export function variantKeyError(key: string): string | null {
  if (!/^[a-z][A-Za-z0-9]*$/.test(key)) return "Variant names use lowerCamelCase: a lowercase letter followed by letters and digits";
  if (RESERVED_PARAM_KEYS.has(key) || key === "new") return `"${key}" is reserved`;
  return null;
}

/** Whether a parameter value is an action (`{ type: "call" | "navigate" | "back" }`): it needs `context`, so it cannot be a constant default. */
export const isActionValue = (value: unknown): boolean =>
  typeof value === "object" && value !== null && ["call", "navigate", "back", "flow"].includes(String((value as { type?: unknown }).type));

/** Whether a parameter value is (or holds) a theme color role, which Dart cannot use as a constructor default. */
export const isRoleValue = (value: unknown): boolean => typeof value === "object" && value !== null && "role" in value;

/* -------------------------------------------------------------- content slot */

/** Container widgets whose children can come from the instance (their Dart constructor takes `child`/`children`). */
export const SLOT_TYPES: ReadonlySet<string> = new Set([
  "Column", "Row", "Stack", "Wrap", "ListView", "GridView", // many children
  "Container", "Padding", "Center", "Align", "Card", "Opacity", "AspectRatio", "SingleChildScrollView", // one child
]);

const MULTI_SLOT_TYPES: ReadonlySet<string> = new Set(["Column", "Row", "Stack", "Wrap", "ListView", "GridView"]);

/** Whether the slot takes a list (`children`) or a single widget (`child`). */
export const slotTakesList = (node: WidgetNode): boolean => MULTI_SLOT_TYPES.has(node.type);

export function slotTarget(component: ComponentDefinition | null | undefined): WidgetNode | null {
  return component?.slotNodeId ? findNode(component.root, component.slotNodeId) : null;
}

/** Why `nodeType` cannot be the slot of a component, or `null`. */
export function slotCandidateError(node: WidgetNode): string | null {
  if (node.type === "Unsupported" || !SLOT_TYPES.has(node.type)) return `${node.type === "Unsupported" ? "This widget" : node.type} cannot be a content slot. Use a Column, Row, Stack, Wrap, Container, Padding, Card, Center, Align…`;
  return null;
}

/** Reserved names: the constructor members of the generated class. */
export const RESERVED_SLOT_KEYS: ReadonlySet<string> = new Set(["key", "child", "children"]);

/** Why `key` cannot name a slot (it becomes a constructor parameter), or `null`. */
export function slotKeyError(component: ComponentDefinition, key: string): string | null {
  if (!/^[a-z][A-Za-z0-9]*$/.test(key)) return "Slot names use lowerCamelCase: a lowercase letter followed by letters and digits";
  if (RESERVED_SLOT_KEYS.has(key)) return `"${key}" is reserved (the component class already has it)`;
  if (component.exposedProps.some((p) => p.key === key)) return `"${key}" is already a parameter of this component`;
  if ((component.slots ?? []).some((s) => s.key === key)) return `A slot named "${key}" already exists`;
  return null;
}

export const namedSlotTarget = (component: ComponentDefinition | null | undefined, key: string): WidgetNode | null => {
  const slot = component?.slots?.find((s) => s.key === key);
  return slot && component ? findNode(component.root, slot.nodeId) : null;
};

/** Every node that receives instance content: the default slot and the named ones. */
export function slotNodeIds(component: ComponentDefinition): string[] {
  return [...(component.slotNodeId ? [component.slotNodeId] : []), ...(component.slots ?? []).map((s) => s.nodeId)];
}

/** An instance's own widgets for the default slot (everything except `SlotContent` wrappers). */
export const defaultSlotChildren = (instance: WidgetNode): WidgetNode[] => instance.children.filter((c) => c.type !== "SlotContent");
/** The `SlotContent` wrappers of an instance, one per named slot. */
export const slotContents = (instance: WidgetNode): Extract<WidgetNode, { type: "SlotContent" }>[] =>
  instance.children.filter((c): c is Extract<WidgetNode, { type: "SlotContent" }> => c.type === "SlotContent");

/** Why a widget of `childType` cannot go into the named slot `key` of `component` (which already holds `existing`), or `null`. */
export function namedSlotChildError(component: ComponentDefinition | null | undefined, key: string, childType: string, existing: number): string | null {
  const target = namedSlotTarget(component, key);
  if (!component || !target) return `"${component?.name ?? "This component"}" has no slot named "${key}".`;
  return getPlacementError({ ...target, children: [] }, childType, existing);
}

/** Why a widget of `childType` cannot be added to an instance of `component` (which already holds `existing` children), or `null`. */
export function slotChildError(component: ComponentDefinition | null | undefined, childType: string, existing: number): string | null {
  const target = slotTarget(component);
  if (!component || !target) return `"${component?.name ?? "This component"}" has no content slot. Open the component and mark a container as its slot.`;
  // The slot's own children are the component's; only the instance's children count against a single-child slot.
  return getPlacementError({ ...target, children: [] }, childType, existing);
}

/** `getPlacementError` that also knows about component slots (instances accept children only through their component's slot). */
export function placementErrorInProject(doc: ProjectDocument, parent: WidgetNode, childType: string, existing: number): string | null {
  if (parent.type === "ComponentInstance") {
    // `SlotContent` wrappers are always allowed (their key is checked when they are created); anything else goes to the default slot.
    if (childType === "SlotContent") return null;
    // `existing` counts every child; the `SlotContent` wrappers are not part of the default slot.
    return slotChildError(getComponent(doc, parent.props.componentId), childType, Math.max(0, existing - slotContents(parent).length));
  }
  if (isBuiltinSlotType(parent.type)) return getPlacementError(parent, childType, existing);
  if (parent.type === "CustomWidget") return childType === "SlotContent" ? null : getPlacementError(parent, childType, existing);
  if (parent.type === "SlotContent") {
    const owner = locateNodeInProject(doc, parent.id)?.parent;
    if (owner && isBuiltinSlotType(owner.type)) return existing >= 1 ? `The "${parent.props.slot}" slot holds a single widget` : getPlacementError({ ...parent, children: [] }, childType, 0);
    if (owner?.type === "CustomWidget") return existing >= 1 ? `The "${parent.props.slot}" slot holds a single widget` : getPlacementError({ ...parent, children: [] }, childType, 0);
    if (owner?.type !== "ComponentInstance") return "Slot content only works inside a component instance";
    return namedSlotChildError(getComponent(doc, owner.props.componentId), parent.props.slot, childType, existing);
  }
  return getPlacementError(parent, childType, existing);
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
export function resolveInstanceRoot(component: ComponentDefinition, overrides: Record<string, unknown>, variantKey?: string): WidgetNode {
  const root = structuredClone(component.root);
  const values = { ...getVariant(component, variantKey)?.values, ...overrides }; // definition < variant < instance
  for (const exposed of component.exposedProps) {
    if (!(exposed.key in values)) continue;
    const target = findNode(root, exposed.target.nodeId);
    if (!target || target.type === "Unsupported" || target.type === "ComponentInstance") continue;
    const value = values[exposed.key];
    if (overrideValueError(target, exposed.target.prop, value) !== null) continue;
    (target as { props: unknown }).props = setPathValue(propsOf(target), exposed.target.prop, value);
  }
  return root;
}

/** The instance as plain widgets: the component's tree with overrides applied and the instance's children in its slot. */
export function materializeInstance(component: ComponentDefinition, instance: Extract<WidgetNode, { type: "ComponentInstance" }>): WidgetNode {
  return fillSlots(resolveInstanceRoot(component, instance.props.overrides, instance.props.variant), slotAssignments(component, instance, ""));
}

/** Which instance widgets go into which slot node (ids prefixed with `prefix::` when the tree has been prefixed). */
function slotAssignments(component: ComponentDefinition, instance: WidgetNode, prefix: string): Map<string, WidgetNode[]> {
  const at = (id: string) => (prefix ? `${prefix}${INSTANCE_ID_SEPARATOR}${id}` : id);
  const out = new Map<string, WidgetNode[]>();
  const own = defaultSlotChildren(instance);
  if (own.length > 0 && component.slotNodeId) out.set(at(component.slotNodeId), own);
  for (const content of slotContents(instance)) {
    const slot = component.slots?.find((s) => s.key === content.props.slot);
    if (slot && content.children.length > 0) out.set(at(slot.nodeId), content.children);
  }
  return out;
}

/** Puts the instance's widgets into their slot nodes; a single-child slot is replaced by the first one. */
function fillSlots(node: WidgetNode, slots: Map<string, WidgetNode[]>): WidgetNode {
  if (slots.size === 0) return node;
  const content = slots.get(node.id);
  const children = node.children.map((c) => fillSlots(c, slots));
  if (!content) return { ...node, children };
  return { ...node, children: slotTakesList(node) ? [...children, ...content] : content.slice(0, 1) };
}

function prefixIds(node: WidgetNode, prefix: string): WidgetNode {
  return { ...node, id: `${prefix}${INSTANCE_ID_SEPARATOR}${node.id}`, children: node.children.map((c) => prefixIds(c, prefix)) };
}

/**
 * Render/layout-only view of a tree where every component instance is replaced by its resolved definition.
 * Inner node ids are prefixed with the instance id (`inst::node`) so they never collide with document ids;
 * `selectableNodeId` maps them back to the instance. Returns `root` itself when it contains no resolvable instance.
 */
export function expandInstances(doc: Pick<ProjectDocument, "components">, root: WidgetNode, depth = 0, prepare?: (node: WidgetNode) => WidgetNode): WidgetNode {
  if (root.type === "ComponentInstance") {
    // `prepare` lets the caller settle the instance first (the canvas applies its conditional parameter values).
    const source = prepare ? prepare(root) : root;
    if (source.type !== "ComponentInstance") return source;
    root = source;
    const component = getComponent(doc, root.props.componentId);
    if (!component || depth >= MAX_EXPANSION_DEPTH) return root;
    let resolved = prefixIds(resolveInstanceRoot(component, root.props.overrides, root.props.variant), root.id);
    resolved = fillSlots(resolved, slotAssignments(component, root, root.id));
    if (root.editor?.hidden) resolved = { ...resolved, editor: { ...resolved.editor, hidden: true } };
    // The instance's own visibility condition wraps the component's (both must hold).
    if (root.visibleWhen) resolved = {
      ...resolved,
      visibleWhen: resolved.visibleWhen
        ? { when: { type: "and", items: [root.visibleWhen.when, resolved.visibleWhen.when] }, elseIf: [...(root.visibleWhen.elseIf ?? []), ...(resolved.visibleWhen.elseIf ?? [])], else: root.visibleWhen.else }
        : root.visibleWhen,
    };
    return expandInstances(doc, resolved, depth + 1, prepare);
  }
  let changed = false;
  const children = root.children.map((child) => {
    const next = expandInstances(doc, child, depth, prepare);
    if (next !== child) changed = true;
    return next;
  });
  return changed ? { ...root, children } : root;
}
