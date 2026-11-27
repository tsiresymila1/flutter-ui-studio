import { produce } from "immer";
import {
  exposedKeyError,
  createId,
  exposablePropError,
  findNode,
  findProperty,
  getComponent,
  getWidgetDefinition,
  listInstances,
  locateNodeInProject,
  getVariant,
  isActionValue,
  isRoleValue,
  materializeInstance,
  overrideColorRefs,
  variantKeyError,
  overrideValueError,
  regenerateIds,
  defaultSlotChildren,
  slotCandidateError,
  slotContents,
  customSlotBlocks,
  builtinSlotBlock,
  builtinSlotsOf,
  isBuiltinSlotType,
  getCustomWidget,
  slotKeyError,
  slotNodeIds,
  walkNodes,
  projectVariableError,
  type ComponentDefinition,
  type ProjectDocument,
  type WidgetNode,
  type WidgetType,
} from "@/core/document";
import { referenceError } from "./node-commands";
import { fail, succeed, type CommandResult } from "./result";

function allNames(doc: ProjectDocument): Set<string> {
  return new Set(doc.components.map((c) => c.name.toLowerCase()));
}

/** `base`, or `base 2`, `base 3`… so that component names stay distinguishable in the UI and in Dart. */
export function uniqueComponentName(doc: ProjectDocument, base: string): string {
  const taken = allNames(doc);
  let name = base;
  for (let i = 2; taken.has(name.toLowerCase()); i += 1) name = `${base} ${i}`;
  return name;
}

export function createInstanceNode(componentId: string): WidgetNode {
  return { id: createId("node"), type: "ComponentInstance", props: { componentId, overrides: {} }, children: [] };
}

/**
 * Turns a widget subtree into a component and puts an instance in its place.
 * The subtree is moved, not copied: its node ids become the component's node ids.
 */
export function createComponentFromNode(doc: ProjectDocument, nodeId: string, name?: string): CommandResult {
  const loc = locateNodeInProject(doc, nodeId);
  if (!loc) return fail("not-found", `Node ${nodeId} not found`);
  if (!loc.parent) return fail("root-protected", "Select a widget inside the screen; a root widget cannot become a component");
  if (loc.node.type === "Unsupported") return fail("invalid-props", "Unsupported widgets cannot become components");
  const { allowedParents } = getWidgetDefinition(loc.node.type as WidgetType);
  if (allowedParents) return fail("invalid-placement", `${loc.node.type} only works inside ${allowedParents.join(" or ")}; wrap it in another widget first`);

  const trimmed = name?.trim();
  const base = trimmed || loc.node.editor?.name || loc.node.type;
  const finalName = uniqueComponentName(doc, base);
  const componentId = createId("component");
  const instance = createInstanceNode(componentId);
  const root: WidgetNode = structuredClone(loc.node);
  // Visibility/lock belong to where the instance sits; the layer name stays with the definition.
  const rootEditor = root.editor?.name ? { name: root.editor.name } : undefined;
  if (rootEditor) root.editor = rootEditor;
  else delete root.editor;
  const instanceEditor = { ...(loc.node.editor?.hidden ? { hidden: true as const } : {}), ...(loc.node.editor?.locked ? { locked: true as const } : {}) };
  if (Object.keys(instanceEditor).length > 0) instance.editor = instanceEditor;

  const definition: ComponentDefinition = { id: componentId, name: finalName, root, exposedProps: [] };
  const next = produce(doc, (draft) => {
    const target = locateNodeInProject(draft, nodeId);
    if (!target?.parent) return;
    target.parent.children.splice(target.index, 1, instance);
    draft.components.push(definition);
  });
  const variableErr = projectVariableError(next);
  if (variableErr) return fail("invalid-reference", variableErr);
  return succeed(next, { label: `Create component ${finalName}`, selectNodeId: instance.id });
}

export function renameComponent(doc: ProjectDocument, componentId: string, name: string): CommandResult {
  const component = getComponent(doc, componentId);
  if (!component) return fail("not-found", `Component ${componentId} not found`);
  const trimmed = name.trim();
  if (!trimmed) return fail("invalid-props", "A component needs a name");
  if (doc.components.some((c) => c.id !== componentId && c.name.toLowerCase() === trimmed.toLowerCase())) {
    return fail("invalid-props", `A component named "${trimmed}" already exists`);
  }
  const next = produce(doc, (draft) => {
    const target = draft.components.find((c) => c.id === componentId);
    if (target) target.name = trimmed;
  });
  return succeed(next, { label: "Rename component", coalesceKey: `rename-component:${componentId}` });
}

/** Refuses while instances exist; detach them first so no document is left with dangling references. */
export function deleteComponent(doc: ProjectDocument, componentId: string): CommandResult {
  const component = getComponent(doc, componentId);
  if (!component) return fail("not-found", `Component ${componentId} not found`);
  const uses = listInstances(doc, componentId);
  if (uses.length > 0) {
    return fail("in-use", `"${component.name}" is used ${uses.length} time${uses.length === 1 ? "" : "s"}. Detach or delete its instances first.`);
  }
  const next = produce(doc, (draft) => {
    draft.components = draft.components.filter((c) => c.id !== componentId);
    // Its own state variables only exist inside it: they go with it.
    if (draft.state) draft.state.variables = draft.state.variables.filter((v) => !(v.scope.type === "component" && v.scope.componentId === componentId));
  });
  return succeed(next, { label: `Delete component ${component.name}`, selectNodeId: null });
}

/** Replaces an instance with an independent copy of the (override-applied) component subtree. */
export function detachInstance(doc: ProjectDocument, instanceId: string): CommandResult {
  const loc = locateNodeInProject(doc, instanceId);
  if (!loc || loc.node.type !== "ComponentInstance") return fail("not-found", `Instance ${instanceId} not found`);
  const component = getComponent(doc, loc.node.props.componentId);
  if (!component) return fail("not-found", "This instance's component no longer exists");
  if (!loc.parent) return fail("root-protected", "A root widget cannot be detached");
  const copy = regenerateIds(materializeInstance(component, loc.node));
  if (loc.node.editor?.hidden || loc.node.editor?.locked) copy.editor = { ...copy.editor, ...loc.node.editor };
  const next = produce(doc, (draft) => {
    const target = locateNodeInProject(draft, instanceId);
    if (target?.parent) target.parent.children.splice(target.index, 1, copy);
  });
  // A copy outside the component cannot keep using the component's own state variables.
  const stateProblem = projectVariableError(next);
  if (stateProblem) return fail("invalid-reference", `${stateProblem}. Remove the uses of the component's state before detaching it.`);
  return succeed(next, { label: `Detach ${component.name}`, selectNodeId: copy.id });
}

/* ------------------------------------------------------------ parameters */

export type ExposePropArgs = { nodeId: string; prop: string; key?: string; label?: string };

function defaultKey(prop: string, taken: Set<string>): string {
  const last = prop.split(".").pop() ?? "value";
  let key = last;
  for (let i = 2; taken.has(key); i += 1) key = `${last}${i}`;
  return key;
}

/** Makes `prop` of a node inside the component a parameter that every instance can override. */
export function exposeComponentProp(doc: ProjectDocument, componentId: string, args: ExposePropArgs): CommandResult {
  const component = getComponent(doc, componentId);
  if (!component) return fail("not-found", `Component ${componentId} not found`);
  const node = findNode(component.root, args.nodeId);
  if (!node) return fail("not-found", "That widget is not part of this component");
  const problem = exposablePropError(node, args.prop);
  if (problem) return fail("invalid-props", problem);
  if (component.exposedProps.some((e) => e.target.nodeId === args.nodeId && e.target.prop === args.prop)) {
    return fail("invalid-props", "This property is already a parameter");
  }
  const taken = new Set(component.exposedProps.map((e) => e.key));
  const key = args.key?.trim() || defaultKey(args.prop, taken);
  {
    const keyError = exposedKeyError(key) ?? ((component.slots ?? []).some((slot) => slot.key === key) ? `"${key}" is already a slot of this component` : null);
    if (keyError) return fail("invalid-props", keyError);
  }
  if (taken.has(key)) return fail("invalid-props", `A parameter named "${key}" already exists`);
  const descriptor = findProperty(node.type as WidgetType, args.prop);
  const label = args.label?.trim() || descriptor?.label || key;

  const next = produce(doc, (draft) => {
    draft.components.find((c) => c.id === componentId)?.exposedProps.push({ key, label, target: { nodeId: args.nodeId, prop: args.prop } });
  });
  return succeed(next, { label: `Expose ${label}` });
}

function scrubOverrides(draft: ProjectDocument, componentId: string, mutate: (overrides: Record<string, unknown>, rules: Record<string, unknown>) => void): void {
  const scan = (root: WidgetNode) =>
    walkNodes(root, (n) => {
      if (n.type !== "ComponentInstance" || n.props.componentId !== componentId) return;
      mutate(n.props.overrides, n.propRules ?? {});
      if (n.propRules && Object.keys(n.propRules).length === 0) delete n.propRules;
    });
  draft.screens.forEach((s) => scan(s.root));
  draft.components.forEach((c) => scan(c.root));
}

export function unexposeComponentProp(doc: ProjectDocument, componentId: string, key: string): CommandResult {
  const component = getComponent(doc, componentId);
  const exposed = component?.exposedProps.find((e) => e.key === key);
  if (!component || !exposed) return fail("not-found", `Parameter "${key}" not found`);
  const next = produce(doc, (draft) => {
    const target = draft.components.find((c) => c.id === componentId);
    if (target) {
      target.exposedProps = target.exposedProps.filter((e) => e.key !== key);
      target.variants?.forEach((v) => void delete v.values[key]);
    }
    scrubOverrides(draft, componentId, (o, rules) => {
      delete o[key];
      delete rules[key];
    });
  });
  return succeed(next, { label: `Remove parameter ${exposed.label}` });
}

/** Renames a parameter's label and/or key; existing instance overrides follow a key rename. */
export function updateComponentParam(doc: ProjectDocument, componentId: string, key: string, patch: { key?: string; label?: string }): CommandResult {
  const component = getComponent(doc, componentId);
  const exposed = component?.exposedProps.find((e) => e.key === key);
  if (!component || !exposed) return fail("not-found", `Parameter "${key}" not found`);
  const nextKey = patch.key === undefined ? key : patch.key.trim();
  const nextLabel = patch.label === undefined ? exposed.label : patch.label.trim();
  if (!nextLabel) return fail("invalid-props", "A parameter needs a label");
  if (nextKey !== key) {
    const keyError = exposedKeyError(nextKey) ?? ((component.slots ?? []).some((slot) => slot.key === nextKey) ? `"${nextKey}" is already a slot of this component` : null);
    if (keyError) return fail("invalid-props", keyError);
    if (component.exposedProps.some((e) => e.key === nextKey)) return fail("invalid-props", `A parameter named "${nextKey}" already exists`);
  }
  const next = produce(doc, (draft) => {
    const target = draft.components.find((c) => c.id === componentId)?.exposedProps.find((e) => e.key === key);
    if (!target) return;
    target.label = nextLabel;
    target.key = nextKey;
    if (nextKey !== key) {
      draft.components.find((c) => c.id === componentId)?.variants?.forEach((v) => {
        if (key in v.values) {
          v.values[nextKey] = v.values[key];
          delete v.values[key];
        }
      });
      scrubOverrides(draft, componentId, (o, rules) => {
        if (key in o) {
          o[nextKey] = o[key];
          delete o[key];
        }
        if (key in rules) {
          rules[nextKey] = rules[key];
          delete rules[key];
        }
      });
    }
  });
  return succeed(next, { label: "Edit parameter", coalesceKey: `param:${componentId}:${key}` });
}

/* ------------------------------------------------------------- overrides */

/** Sets (or, with `undefined`, resets to the component default) one parameter of an instance. */
export function setInstanceOverride(doc: ProjectDocument, instanceId: string, key: string, value: unknown): CommandResult {
  const loc = locateNodeInProject(doc, instanceId);
  if (!loc || loc.node.type !== "ComponentInstance") return fail("not-found", `Instance ${instanceId} not found`);
  const component = getComponent(doc, loc.node.props.componentId);
  if (!component) return fail("not-found", "This instance's component no longer exists");
  const exposed = component.exposedProps.find((e) => e.key === key);
  if (!exposed) return fail("not-found", `"${component.name}" has no parameter "${key}"`);
  if (value !== undefined) {
    const target = findNode(component.root, exposed.target.nodeId);
    if (!target) return fail("not-found", "The parameter's target widget no longer exists");
    const error = overrideValueError(target, exposed.target.prop, value);
    if (error) return fail("invalid-props", error);
    const candidate: WidgetNode = { ...loc.node, props: { ...loc.node.props, overrides: { ...loc.node.props.overrides, [key]: value } } };
    const refError = referenceError(doc, candidate);
    if (refError) return fail("invalid-reference", refError);
  }
  const next = produce(doc, (draft) => {
    const target = locateNodeInProject(draft, instanceId);
    if (!target || target.node.type !== "ComponentInstance") return;
    if (value === undefined) delete target.node.props.overrides[key];
    else target.node.props.overrides[key] = structuredClone(value);
  });
  return succeed(next, { label: `Set ${exposed.label}`, coalesceKey: `override:${instanceId}:${key}` });
}

export function resetInstanceOverrides(doc: ProjectDocument, instanceId: string): CommandResult {
  const loc = locateNodeInProject(doc, instanceId);
  if (!loc || loc.node.type !== "ComponentInstance") return fail("not-found", `Instance ${instanceId} not found`);
  if (Object.keys(loc.node.props.overrides).length === 0) return fail("invalid-props", "This instance has no overrides");
  const next = produce(doc, (draft) => {
    const target = locateNodeInProject(draft, instanceId);
    if (target && target.node.type === "ComponentInstance") target.node.props.overrides = {};
  });
  return succeed(next, { label: "Reset instance parameters" });
}

/* ------------------------------------------------------------ content slot */

/** Marks a container of the component as its content slot (instances put their own children there), or clears it with `null`. */
export function setComponentSlot(doc: ProjectDocument, componentId: string, nodeId: string | null): CommandResult {
  const component = getComponent(doc, componentId);
  if (!component) return fail("not-found", `Component ${componentId} not found`);
  if (nodeId === null) {
    if (!component.slotNodeId) return fail("invalid-props", "This component has no content slot");
    const filled = listInstances(doc, componentId).filter((ref) => (defaultSlotChildren(locateNodeInProject(doc, ref.nodeId)?.node ?? { children: [] } as unknown as WidgetNode).length) > 0).length;
    if (filled > 0) return fail("in-use", `${filled} instance${filled === 1 ? " has" : "s have"} content in the slot. Empty ${filled === 1 ? "it" : "them"} first.`);
    const next = produce(doc, (d) => {
      const target = d.components.find((c) => c.id === componentId);
      if (target) delete target.slotNodeId;
    });
    return succeed(next, { label: "Remove content slot" });
  }
  const node = findNode(component.root, nodeId);
  if (!node) return fail("not-found", "That widget is not part of this component");
  const problem = slotCandidateError(node);
  if (problem) return fail("invalid-props", problem);
  if (slotNodeIds(component).includes(nodeId)) return fail("invalid-props", "This widget is already a content slot");
  if (component.slotNodeId) return fail("invalid-props", "The component already has a content slot; remove it first");
  const next = produce(doc, (d) => {
    const target = d.components.find((c) => c.id === componentId);
    if (target) target.slotNodeId = nodeId;
  });
  return succeed(next, { label: "Set content slot" });
}

/* --------------------------------------------------------------- variants */

function scrubVariantRefs(draft: ProjectDocument, componentId: string, mutate: (props: Extract<WidgetNode, { type: "ComponentInstance" }>["props"]) => void): void {
  const scan = (root: WidgetNode) =>
    walkNodes(root, (n) => {
      if (n.type === "ComponentInstance" && n.props.componentId === componentId) mutate(n.props);
    });
  draft.screens.forEach((s) => scan(s.root));
  draft.components.forEach((c) => scan(c.root));
}

function uniqueVariantKey(component: ComponentDefinition, base: string): string {
  const taken = new Set((component.variants ?? []).map((v) => v.key));
  let key = base;
  for (let i = 2; taken.has(key); i += 1) key = `${base}${i}`;
  return key;
}

const toKey = (name: string) => {
  const words = name.trim().replace(/[^A-Za-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  const camel = words.map((w, i) => (i === 0 ? w.charAt(0).toLowerCase() + w.slice(1) : w.charAt(0).toUpperCase() + w.slice(1))).join("");
  return /^[a-z]/.test(camel) ? camel : `variant${camel}`;
};

/** Adds a named preset of parameter values (`Card.dark(...)` in Dart). It starts empty: set only what differs from the default. */
export function addComponentVariant(doc: ProjectDocument, componentId: string, name: string, key?: string): CommandResult {
  const component = getComponent(doc, componentId);
  if (!component) return fail("not-found", `Component ${componentId} not found`);
  const label = name.trim();
  if (!label) return fail("invalid-props", "A variant needs a name");
  if ((component.variants ?? []).some((v) => v.name.toLowerCase() === label.toLowerCase())) return fail("invalid-props", `A variant named "${label}" already exists`);
  const finalKey = key?.trim() || uniqueVariantKey(component, toKey(label));
  const keyProblem = variantKeyError(finalKey);
  if (keyProblem) return fail("invalid-props", keyProblem);
  if ((component.variants ?? []).some((v) => v.key === finalKey)) return fail("invalid-props", `A variant "${finalKey}" already exists`);
  const next = produce(doc, (d) => {
    const target = d.components.find((c) => c.id === componentId);
    if (target) (target.variants ??= []).push({ key: finalKey, name: label, values: {} });
  });
  return succeed(next, { label: `Add variant ${label}` });
}

/** Renames a variant's label and/or Dart name; instances that use it follow a key rename. */
export function updateComponentVariant(doc: ProjectDocument, componentId: string, key: string, patch: { key?: string; name?: string }): CommandResult {
  const component = getComponent(doc, componentId);
  const variant = component?.variants?.find((v) => v.key === key);
  if (!component || !variant) return fail("not-found", `Variant "${key}" not found`);
  const nextKey = patch.key === undefined ? key : patch.key.trim();
  const nextName = patch.name === undefined ? variant.name : patch.name.trim();
  if (!nextName) return fail("invalid-props", "A variant needs a name");
  if (nextKey !== key) {
    const keyProblem = variantKeyError(nextKey);
    if (keyProblem) return fail("invalid-props", keyProblem);
    if ((component.variants ?? []).some((v) => v.key === nextKey)) return fail("invalid-props", `A variant "${nextKey}" already exists`);
  }
  const next = produce(doc, (d) => {
    const target = d.components.find((c) => c.id === componentId)?.variants?.find((v) => v.key === key);
    if (!target) return;
    target.name = nextName;
    target.key = nextKey;
    if (nextKey !== key) {
      scrubVariantRefs(d, componentId, (props) => {
        if (props.variant === key) props.variant = nextKey;
      });
    }
  });
  return succeed(next, { label: "Edit variant", coalesceKey: `variant:${componentId}:${key}` });
}

/** Deletes a variant; instances that used it go back to the default values. */
export function deleteComponentVariant(doc: ProjectDocument, componentId: string, key: string): CommandResult {
  const component = getComponent(doc, componentId);
  const variant = component?.variants?.find((v) => v.key === key);
  if (!component || !variant) return fail("not-found", `Variant "${key}" not found`);
  const next = produce(doc, (d) => {
    const target = d.components.find((c) => c.id === componentId);
    if (!target?.variants) return;
    target.variants = target.variants.filter((v) => v.key !== key);
    if (target.variants.length === 0) delete target.variants;
    scrubVariantRefs(d, componentId, (props) => {
      if (props.variant === key) delete props.variant;
    });
  });
  return succeed(next, { label: `Delete variant ${variant.name}` });
}

/** Sets (or, with `undefined`, removes) the value a variant gives to one parameter. */
export function setVariantValue(doc: ProjectDocument, componentId: string, variantKey: string, paramKey: string, value: unknown): CommandResult {
  const component = getComponent(doc, componentId);
  const variant = component?.variants?.find((v) => v.key === variantKey);
  if (!component || !variant) return fail("not-found", `Variant "${variantKey}" not found`);
  const exposed = component.exposedProps.find((e) => e.key === paramKey);
  if (!exposed) return fail("not-found", `"${component.name}" has no parameter "${paramKey}"`);
  if (value !== undefined) {
    const target = findNode(component.root, exposed.target.nodeId);
    if (!target) return fail("not-found", "The parameter's target widget no longer exists");
    const error = overrideValueError(target, exposed.target.prop, value);
    if (error) return fail("invalid-props", error);
    if (isActionValue(value)) return fail("invalid-props", "Action parameters have no constant default, so a variant cannot set them; set the action on the instance instead");
    if (isRoleValue(value)) return fail("invalid-props", "Variant values become constant defaults in Dart; use a custom color or token instead of a theme color role");
    const refs = overrideColorRefs({ value });
    const known = new Set(doc.theme.colors.map((t) => t.id));
    const missing = refs.find((id) => !known.has(id));
    if (missing) return fail("invalid-reference", `unknown color token "${missing}"`);
  }
  const next = produce(doc, (d) => {
    const target = d.components.find((c) => c.id === componentId)?.variants?.find((v) => v.key === variantKey);
    if (!target) return;
    if (value === undefined) delete target.values[paramKey];
    else target.values[paramKey] = structuredClone(value);
  });
  return succeed(next, { label: `Set ${exposed.label} for ${variant.name}`, coalesceKey: `variant-value:${componentId}:${variantKey}:${paramKey}` });
}

/** Chooses which variant an instance uses (`undefined` = default). Its own overrides still win over the variant's values. */
export function setInstanceVariant(doc: ProjectDocument, instanceId: string, variantKey: string | undefined): CommandResult {
  const loc = locateNodeInProject(doc, instanceId);
  if (!loc || loc.node.type !== "ComponentInstance") return fail("not-found", `Instance ${instanceId} not found`);
  const component = getComponent(doc, loc.node.props.componentId);
  if (!component) return fail("not-found", "This instance's component no longer exists");
  if (variantKey !== undefined && !getVariant(component, variantKey)) return fail("not-found", `"${component.name}" has no variant "${variantKey}"`);
  const next = produce(doc, (d) => {
    const target = locateNodeInProject(d, instanceId);
    if (!target || target.node.type !== "ComponentInstance") return;
    if (variantKey === undefined) delete target.node.props.variant;
    else target.node.props.variant = variantKey;
  });
  return succeed(next, { label: variantKey === undefined ? "Use default variant" : `Use variant ${getVariant(component, variantKey)?.name ?? variantKey}` });
}

/* ------------------------------------------------------------ named slots */

/** Adds a named slot (`Card(header: …)`): `nodeId`, a container of the component, receives each instance's widgets for it. */
export function addComponentSlot(doc: ProjectDocument, componentId: string, key: string, nodeId: string): CommandResult {
  const component = getComponent(doc, componentId);
  if (!component) return fail("not-found", `Component ${componentId} not found`);
  const trimmed = key.trim();
  const keyProblem = slotKeyError(component, trimmed);
  if (keyProblem) return fail("invalid-props", keyProblem);
  const node = findNode(component.root, nodeId);
  if (!node) return fail("not-found", "That widget is not part of this component");
  const problem = slotCandidateError(node);
  if (problem) return fail("invalid-props", problem);
  if (slotNodeIds(component).includes(nodeId)) return fail("invalid-props", "This widget is already a slot");
  const next = produce(doc, (d) => {
    const target = d.components.find((c) => c.id === componentId);
    if (target) (target.slots ??= []).push({ key: trimmed, nodeId });
  });
  return succeed(next, { label: `Add slot ${trimmed}` });
}

/** Removes a named slot. Refused while an instance has widgets in it; empty content blocks are removed with it. */
export function removeComponentSlot(doc: ProjectDocument, componentId: string, key: string): CommandResult {
  const component = getComponent(doc, componentId);
  const slot = component?.slots?.find((s) => s.key === key);
  if (!component || !slot) return fail("not-found", `Slot "${key}" not found`);
  const filled = listInstances(doc, componentId).filter((ref) => {
    const inst = locateNodeInProject(doc, ref.nodeId)?.node;
    return inst ? slotContents(inst).some((c) => c.props.slot === key && c.children.length > 0) : false;
  }).length;
  if (filled > 0) return fail("in-use", `${filled} instance${filled === 1 ? " has" : "s have"} widgets in "${key}". Empty ${filled === 1 ? "it" : "them"} first.`);
  const next = produce(doc, (d) => {
    const target = d.components.find((c) => c.id === componentId);
    if (!target?.slots) return;
    target.slots = target.slots.filter((s) => s.key !== key);
    if (target.slots.length === 0) delete target.slots;
    const clean = (root: WidgetNode) =>
      walkNodes(root, (n) => {
        if (n.type === "ComponentInstance" && n.props.componentId === componentId) n.children = n.children.filter((c) => !(c.type === "SlotContent" && c.props.slot === key));
      });
    d.screens.forEach((s) => clean(s.root));
    d.components.forEach((c) => clean(c.root));
  });
  return succeed(next, { label: `Remove slot ${key}` });
}

/** Creates the (empty) content block of a named slot inside an instance, ready to receive widgets. */
export function addSlotContent(doc: ProjectDocument, instanceId: string, slotKey: string): CommandResult {
  const loc = locateNodeInProject(doc, instanceId);
  if (loc && isBuiltinSlotType(loc.node.type)) {
    if (!builtinSlotsOf(loc.node.type).some((s) => s.key === slotKey)) return fail("not-found", `${loc.node.type} has no slot "${slotKey}"`);
    if (builtinSlotBlock(loc.node, slotKey)) return fail("invalid-props", `"${slotKey}" already has a content block`);
    const block: WidgetNode = { id: createId("node"), type: "SlotContent", props: { slot: slotKey }, children: [] };
    return succeed(produce(doc, (d) => void locateNodeInProject(d, instanceId)?.node.children.push(block)), { label: `Add ${slotKey} slot`, selectNodeId: block.id });
  }
  if (loc?.node.type === "CustomWidget") {
    const def = getCustomWidget(doc, loc.node.props.widgetId);
    if (!def?.props.some((p) => p.type === "widget" && p.key === slotKey)) return fail("not-found", `"${def?.name ?? "This widget"}" has no widget prop "${slotKey}"`);
    if (customSlotBlocks(loc.node).some((c) => c.props.slot === slotKey)) return fail("invalid-props", `"${slotKey}" already has a content block`);
    const custom: WidgetNode = { id: createId("node"), type: "SlotContent", props: { slot: slotKey }, children: [] };
    return succeed(produce(doc, (d) => void locateNodeInProject(d, instanceId)?.node.children.push(custom)), { label: `Add ${slotKey} content`, selectNodeId: custom.id });
  }
  if (!loc || loc.node.type !== "ComponentInstance") return fail("not-found", `Instance ${instanceId} not found`);
  const component = getComponent(doc, loc.node.props.componentId);
  if (!component?.slots?.some((s) => s.key === slotKey)) return fail("not-found", `"${component?.name ?? "This component"}" has no slot "${slotKey}"`);
  if (slotContents(loc.node).some((c) => c.props.slot === slotKey)) return fail("invalid-props", `"${slotKey}" already has a content block`);
  const block: WidgetNode = { id: createId("node"), type: "SlotContent", props: { slot: slotKey }, children: [] };
  const next = produce(doc, (d) => {
    const target = locateNodeInProject(d, instanceId);
    if (target) target.node.children.push(block);
  });
  return succeed(next, { label: `Add ${slotKey} content`, selectNodeId: block.id });
}
