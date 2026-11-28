import { produce } from "immer";
import {
  CUSTOM_WIDGET_DOC_LIMIT,
  CUSTOM_WIDGET_LIMIT,
  FUNCTION_IMPORT_LIMIT,
  createId,
  customPropsError,
  customSlotBlocks,
  customValueFits,
  customWidgetNameError,
  customWidgetsOf,
  defaultCustomWidgetBody,
  functionBodyError,
  functionImportError,
  getCustomWidget,
  locateNodeInProject,
  walkNodes,
  widgetSlotProps,
  type CustomPropValue,
  type CustomWidgetDefinition,
  type CustomWidgetProp,
  type ProjectDocument,
  type WidgetNode,
} from "@/core/document";
import { fail, succeed, type CommandResult } from "./result";

type CustomNode = Extract<WidgetNode, { type: "CustomWidget" }>;

function nameError(doc: ProjectDocument, name: string, exceptId?: string): string | null {
  const bad = customWidgetNameError(name);
  if (bad) return bad;
  const lower = name.toLowerCase();
  if (customWidgetsOf(doc).some((w) => w.id !== exceptId && w.name.toLowerCase() === lower)) return `A custom widget named "${name}" already exists`;
  if (doc.components.some((c) => c.name.toLowerCase() === lower)) return `A component is already named "${name}"`;
  return null;
}

function importsError(imports: readonly string[]): string | null {
  if (imports.length > FUNCTION_IMPORT_LIMIT) return `At most ${FUNCTION_IMPORT_LIMIT} imports`;
  return imports.map(functionImportError).find(Boolean) ?? null;
}

/** Every custom-widget instance of `widgetId`, in screens and components. */
function forEachInstance(doc: ProjectDocument, widgetId: string, visit: (node: CustomNode) => void): void {
  const scan = (root: WidgetNode) =>
    walkNodes(root, (n) => {
      if (n.type === "CustomWidget" && n.props.widgetId === widgetId) visit(n);
    });
  doc.screens.forEach((s) => scan(s.root));
  doc.components.forEach((c) => scan(c.root));
}

export const countCustomInstances = (doc: ProjectDocument, widgetId: string): number => {
  let n = 0;
  forEachInstance(doc, widgetId, () => (n += 1));
  for (const screen of doc.screens) if (screen.scaffold?.customBottomBar?.widgetId === widgetId) n += 1;
  return n;
};

const slotBlock = (slot: string): WidgetNode => ({ id: createId("node"), type: "SlotContent", props: { slot }, children: [] });

/** A new instance with an empty slot block for each of the widget's widget props. */
export function createCustomWidgetNode(def: CustomWidgetDefinition): WidgetNode {
  return { id: createId("node"), type: "CustomWidget", props: { widgetId: def.id, values: {} }, children: widgetSlotProps(def).map((p) => slotBlock(p.key)) };
}

export function addCustomWidget(doc: ProjectDocument, args: { name: string; props?: CustomWidgetProp[]; body?: string }): CommandResult {
  const name = args.name.trim();
  const bad = nameError(doc, name);
  if (bad) return fail(customWidgetsOf(doc).some((w) => w.name.toLowerCase() === name.toLowerCase()) ? "duplicate-id" : "invalid-props", bad);
  if (customWidgetsOf(doc).length >= CUSTOM_WIDGET_LIMIT) return fail("invalid-props", `At most ${CUSTOM_WIDGET_LIMIT} custom widgets`);
  const props = args.props ?? [];
  const propsBad = customPropsError(props);
  if (propsBad) return fail("invalid-props", propsBad);
  const body = args.body ?? defaultCustomWidgetBody;
  const bodyBad = functionBodyError(body);
  if (bodyBad) return fail("invalid-props", bodyBad);
  const definition: CustomWidgetDefinition = { id: createId("customWidget"), name, props, body };
  return succeed(produce(doc, (d) => void (d.customWidgets = [...(d.customWidgets ?? []), definition])), { label: "Add custom widget" });
}

/**
 * Edits the body, imports, description or props. Changing props keeps the instances valid: values whose prop is gone or
 * whose type changed are dropped, slot blocks of removed widget props are removed (with what they hold), and new widget props get a block.
 */
export function updateCustomWidget(doc: ProjectDocument, id: string, patch: { body?: string; imports?: string[]; doc?: string; props?: CustomWidgetProp[] }): CommandResult {
  if (!getCustomWidget(doc, id)) return fail("not-found", "Custom widget not found");
  if (patch.body !== undefined) {
    const bad = functionBodyError(patch.body);
    if (bad) return fail("invalid-props", bad);
  }
  if (patch.imports !== undefined) {
    const bad = importsError(patch.imports);
    if (bad) return fail("invalid-props", bad);
  }
  if (patch.props !== undefined) {
    const bad = customPropsError(patch.props);
    if (bad) return fail("invalid-props", bad);
  }
  if (patch.doc !== undefined && patch.doc.length > CUSTOM_WIDGET_DOC_LIMIT) return fail("invalid-props", `The description is longer than ${CUSTOM_WIDGET_DOC_LIMIT} characters`);
  const next = produce(doc, (d) => {
    const w = d.customWidgets?.find((x) => x.id === id);
    if (!w) return;
    if (patch.body !== undefined) w.body = patch.body;
    if (patch.imports !== undefined) {
      if (patch.imports.length > 0) w.imports = patch.imports;
      else delete w.imports;
    }
    if (patch.doc !== undefined) {
      if (patch.doc.trim()) w.doc = patch.doc;
      else delete w.doc;
    }
    if (patch.props === undefined) return;
    w.props = patch.props;
    const slots = new Set(widgetSlotProps(w).map((p) => p.key));
    const scan = (root: WidgetNode) =>
      walkNodes(root, (n) => {
        if (n.type !== "CustomWidget" || n.props.widgetId !== id) return;
        for (const key of Object.keys(n.props.values)) {
          const prop = w.props.find((p) => p.key === key);
          if (!prop || !customValueFits(prop, n.props.values[key])) delete n.props.values[key];
        }
        // Conditional values of a prop that is gone, or whose type changed, go with it.
        for (const [key, rules] of Object.entries(n.propRules ?? {})) {
          const prop = w.props.find((p) => p.key === key);
          const kept = prop && prop.type !== "widget" ? rules.filter((r) => customValueFits(prop, r.value)) : [];
          if (kept.length > 0 && n.propRules) n.propRules[key] = kept;
          else if (n.propRules) delete n.propRules[key];
        }
        if (n.propRules && Object.keys(n.propRules).length === 0) delete n.propRules;
        n.children = n.children.filter((c) => c.type === "SlotContent" && slots.has(c.props.slot));
        for (const key of slots) if (!customSlotBlocks(n).some((b) => b.props.slot === key)) n.children.push(slotBlock(key));
      });
    d.screens.forEach((s) => scan(s.root));
    d.components.forEach((c) => scan(c.root));
  });
  return succeed(next, { label: "Edit custom widget", coalesceKey: `cw:${id}` });
}

export function renameCustomWidget(doc: ProjectDocument, id: string, name: string): CommandResult {
  const current = getCustomWidget(doc, id);
  if (!current) return fail("not-found", "Custom widget not found");
  const next = name.trim();
  if (next === current.name) return succeed(doc, { label: "Rename custom widget" });
  const bad = nameError(doc, next, id);
  if (bad) return fail("invalid-props", bad);
  return succeed(produce(doc, (d) => void (d.customWidgets && (d.customWidgets.find((w) => w.id === id)!.name = next))), { label: "Rename custom widget", coalesceKey: `cw-name:${id}` });
}

/** A widget that is still placed somewhere cannot be deleted: its instances would have no definition. */
export function deleteCustomWidget(doc: ProjectDocument, id: string): CommandResult {
  const def = getCustomWidget(doc, id);
  if (!def) return fail("not-found", "Custom widget not found");
  const used = countCustomInstances(doc, id);
  if (used > 0) return fail("invalid-props", `"${def.name}" is used ${used} time${used === 1 ? "" : "s"}: remove those widgets first`);
  const rest = customWidgetsOf(doc).filter((w) => w.id !== id);
  return succeed(produce(doc, (d) => void (rest.length > 0 ? (d.customWidgets = rest) : delete d.customWidgets)), { label: "Delete custom widget" });
}

/** Sets (or, with `undefined`, clears back to the default) one value prop of an instance. */
export function setCustomWidgetValue(doc: ProjectDocument, nodeId: string, key: string, value: CustomPropValue | undefined): CommandResult {
  const loc = locateNodeInProject(doc, nodeId);
  if (!loc || loc.node.type !== "CustomWidget") return fail("not-found", `Custom widget ${nodeId} not found`);
  const prop = getCustomWidget(doc, loc.node.props.widgetId)?.props.find((p) => p.key === key);
  if (!prop || prop.type === "widget") return fail("not-found", `No value prop "${key}"`);
  if (value !== undefined && !customValueFits(prop, value)) return fail("invalid-props", `"${key}" must be a valid ${prop.type}`);
  const next = produce(doc, (d) => {
    const target = locateNodeInProject(d, nodeId);
    if (!target || target.node.type !== "CustomWidget") return;
    if (value === undefined) delete target.node.props.values[key];
    else target.node.props.values[key] = value;
  });
  return succeed(next, { label: `Set ${key}`, coalesceKey: `cwv:${nodeId}:${key}` });
}
