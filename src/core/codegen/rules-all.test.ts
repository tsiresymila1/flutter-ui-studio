import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  addCustomWidget,
  addPropRule,
  addScaffoldRule,
  addTextStyleToken,
  addVariable,
  createComponentFromNode,
  createCustomWidgetNode,
  createInstanceNode,
  exposeComponentProp,
  insertNode,
  setNodeProp,
  setNodeVisibility,
  setScaffoldPart,
  setScaffoldVisibility,
} from "@/core/commands";
import {
  SCAFFOLD_PARTS,
  WIDGET_TYPES,
  applyScaffoldConditions,
  controlDefault,
  controlTakesRules,
  createProject,
  createWidgetNode,
  customWidgetsOf,
  evaluateCondition,
  getPathValue,
  getWidgetDefinition,
  isBuiltinSlotType,
  locateNodeInProject,
  ruleSeed,
  ruleTargetOf,
  scaffoldRuleTarget,
  visibilityNodeError,
  type Condition,
  type ObjectField,
  type ProjectDocument,
  type PropertyControl,
  type WidgetNode,
  type WidgetType,
} from "@/core/document";
import { applyPropRules } from "@/features/canvas/preview/conditions";
import { generateDart } from "./generate";

/**
 * Generic enumerations: nothing here names a widget or a property. Every widget type of the registry must take a visibility condition,
 * and every property the registry (and the chrome's descriptors) describes must take conditional values, validate them, generate
 * Dart that reads the variable, and show up in the canvas preview. A new widget or property is covered the day it is added.
 */

type Step = { ok: boolean; doc?: ProjectDocument; error?: { message: string } };
const ok = (r: unknown): ProjectDocument => {
  const s = r as Step;
  if (!s.ok || !s.doc) throw new Error(s.error?.message ?? "failed");
  return s.doc;
};
const fails = (r: unknown): string => {
  const s = r as Step;
  if (s.ok) throw new Error("expected a failure");
  return s.error?.message ?? "";
};

/** Widgets that are structure, not widgets of their own: a condition goes on what they hold. */
const NOT_WIDGETS: readonly WidgetType[] = ["SlotContent"];

function base(): { doc: ProjectDocument; flag: string; when: Condition } {
  let doc = createProject("All");
  doc = ok(addTextStyleToken(doc, { name: "headline", style: { fontSize: 20 } }));
  doc = ok(addVariable(doc, { name: "flag", type: "bool", initial: false }));
  const flag = doc.state?.variables[0].id ?? "";
  return { doc, flag, when: { type: "compare", left: { type: "variable", variableId: flag }, op: "eq", right: { type: "value", value: false } } };
}

const screenSource = (doc: ProjectDocument): string => (generateDart(doc, { project: true }).files.find((f) => f.path.includes("/presentation/"))?.content ?? "").replace(/\s+/g, " ");
const errors = (doc: ProjectDocument) => generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error");

/** Puts a widget of `type` where it is allowed (a Stack for Positioned...), and returns the document and the node. */
function place(doc: ProjectDocument, type: WidgetType): { doc: ProjectDocument; node: WidgetNode } {
  let parentId = doc.screens[0].root.id;
  const parentType = getWidgetDefinition(type).allowedParents?.find((p) => p !== "Row" && p !== "Column");
  if (parentType) {
    const parent = createWidgetNode(parentType) as WidgetNode;
    doc = ok(insertNode(doc, { parentId, node: parent }));
    parentId = parent.id;
  }
  const node = createWidgetNode(type) as WidgetNode;
  doc = ok(insertNode(doc, { parentId, node }));
  // A container holds something, so what a property changes (spacing between children...) shows in the export.
  const rule = isBuiltinSlotType(type) ? "none" : getWidgetDefinition(type).childRule; // TextField and ListTile take only slot blocks
  for (let i = 0; i < (rule === "multi" ? 2 : rule === "single" ? 1 : 0); i += 1) doc = ok(insertNode(doc, { parentId: node.id, node: createWidgetNode("Text") as WidgetNode }));
  return { doc, node };
}

describe("every widget supports a visibility condition", () => {
  const types = WIDGET_TYPES.filter((t) => !NOT_WIDGETS.includes(t) && t !== "ComponentInstance" && t !== "CustomWidget");

  it.each(types)("%s: the command accepts it and the export reads the variable", (type) => {
    const { doc: start, when } = base();
    const { doc: placed, node } = place(start, type);
    expect(visibilityNodeError(node)).toBeNull();
    const doc = ok(setNodeVisibility(placed, node.id, { when, else: "remove" }));
    expect(locateNodeInProject(doc, node.id)?.node.visibleWhen).toBeDefined();
    expect(errors(doc)).toEqual([]);
    expect(screenSource(doc)).toContain("ref.watch(flagProvider) == false");
  });

  it("component instances and custom widgets take it too (and only slot content is exempt)", () => {
    const { doc: start, when } = base();
    const text = createWidgetNode("Text") as WidgetNode;
    let doc = ok(insertNode(start, { parentId: start.screens[0].root.id, node: text }));
    doc = ok(createComponentFromNode(doc, text.id));
    const instance = locateNodeInProject(doc, doc.screens[0].root.children[0].id)?.node as WidgetNode;
    expect(instance.type).toBe("ComponentInstance");
    doc = ok(setNodeVisibility(doc, instance.id, { when, else: "remove" }));
    expect(screenSource(doc)).toContain("ref.watch(flagProvider) == false");

    const second = base();
    let cw = ok(addCustomWidget(second.doc, { name: "Pill", props: [{ key: "title", type: "string", default: "x" }] }));
    const node = createCustomWidgetNode(customWidgetsOf(cw)[0]);
    cw = ok(insertNode(cw, { parentId: cw.screens[0].root.id, node }));
    cw = ok(setNodeVisibility(cw, node.id, { when: second.when, else: "remove" }));
    expect(screenSource(cw)).toContain("ref.watch(flagProvider) == false");

    expect(NOT_WIDGETS).toEqual(["SlotContent"]);
    expect(visibilityNodeError({ id: "x", type: "SlotContent", props: { slot: "a" }, children: [] } as WidgetNode)).toMatch(/not a widget/);
  });
});

/* ----------------------------------------------------------- property paths */

type PathCase = { path: string; control: PropertyControl };

/** Every path a descriptor (and, inside it, object fields, edge-inset sides and radius corners) can have rules on. */
function pathsOf(path: string, control: PropertyControl): PathCase[] {
  const out: PathCase[] = [{ path, control }];
  if (control.kind === "object") for (const f of control.fields) out.push(...pathsOf(`${path}.${f.key}`, f.control));
  if (control.kind === "edgeInsets") for (const side of ["top", "right", "bottom", "left"]) out.push({ path: `${path}.${side}`, control: { kind: "number", min: 0 } });
  if (control.kind === "radius") for (const c of ["topLeft", "topRight", "bottomRight", "bottomLeft"]) out.push({ path: `${path}.${c}`, control: { kind: "number", min: 0 } });
  return out;
}

/** Values of the control to try as a rule's value, most different from `current` first (the schema may refuse some: a slider value beyond its max). */
function candidates(control: PropertyControl, current: unknown): unknown[] {
  switch (control.kind) {
    case "text":
      return [typeof current === "string" && current.startsWith("http") ? `${current}?v=2` : typeof current === "string" && current !== "" ? `${current}!` : "https://example.com/a.png", "t!"];
    case "number": {
      const n = typeof current === "number" ? current : 1;
      return [n + 1, n - 1, n / 2, n * 2, 0.5].filter((v) => v >= (control.min ?? -Infinity) && v <= (control.max ?? Infinity) && v !== current && (!control.integer || Number.isInteger(v)));
    }
    case "select":
      return control.options.map((o) => o.value).filter((v) => v !== current);
    case "boolean":
      return [current !== true];
    case "color":
      return [JSON.stringify(current) === JSON.stringify({ hex: "#123456" }) ? { hex: "#654321" } : { hex: "#123456" }];
    case "dimension":
      return [typeof current === "number" ? current + 1 : 10];
    case "edgeInsets":
      return [{ top: 1, right: 2, bottom: 3, left: 4 }];
    case "radius":
      return [typeof current === "number" ? current + 1 : 7];
    case "icon":
      return [current === "home" ? "search" : "home"];
    case "strings":
      return [[...(Array.isArray(current) ? current : []), "Extra"]];
    case "object": {
      const base = structuredClone((current ?? controlDefault(control)) as Record<string, unknown>);
      const out: unknown[] = [];
      for (const f of control.fields) {
        if (base[f.key] === undefined) continue;
        for (const alt of candidates(f.control, base[f.key])) out.push({ ...base, [f.key]: alt });
      }
      return out.length > 0 ? out : [base];
    }
    case "list": {
      const items = structuredClone((Array.isArray(current) && current.length > 0 ? current : controlDefault(control)) as unknown[]);
      return candidates({ kind: "object", fields: control.item }, items[0]).map((first) => [first, ...items.slice(1)]);
    }
    case "textStyleToken":
      return [];
    default:
      return [];
  }
}

describe("conditional values on every property of every widget (generic over the registry)", () => {
  const types = WIDGET_TYPES.filter((t) => !NOT_WIDGETS.includes(t) && t !== "ComponentInstance" && t !== "CustomWidget");
  const cases = types.flatMap((type) => getWidgetDefinition(type).properties.flatMap((d) => pathsOf(d.path, d.control).map((p) => ({ type, descriptorPath: d.path, ...p }))));

  it("covers every widget type and many properties", () => {
    expect(types.length).toBeGreaterThan(20);
    expect(cases.length).toBeGreaterThan(200);
  });

  it("only leaves out actions, variable bindings, sample rows and imported images (they are not plain values)", () => {
    const { doc } = base();
    for (const c of cases) {
      const { doc: placed, node } = place(doc, c.type);
      const target = ruleTargetOf(placed, node, c.path);
      if (typeof target === "string") expect(controlTakesRules(c.control), `${c.type}.${c.path}: ${target}`).toBe(false);
      else expect(controlTakesRules(c.control), `${c.type}.${c.path}`).toBe(true);
    }
    const left = new Set(cases.filter((c) => !controlTakesRules(c.control)).map((c) => c.control.kind));
    expect([...left].sort()).toEqual(["action", "asset", "dataset", "stateVariable", "variable"].filter((k) => left.has(k as never)).sort());
  });

  /** Every optional property of the node set to its initial value (what turning each one on in the inspector does): the "fully set" widget. */
  function populate(doc: ProjectDocument, nodeId: string, type: WidgetType): ProjectDocument {
    let next = doc;
    for (const d of getWidgetDefinition(type).properties) {
      if (!d.optional || d.initial === undefined || !controlTakesRules(d.control) || d.control.kind === "textStyleToken") continue;
      const tried = setNodeProp(next, nodeId, d.path, structuredClone(d.initial));
      if (tried.ok) next = tried.doc;
    }
    return next;
  }

  it.each(cases.filter((c) => controlTakesRules(c.control)).map((c) => [`${c.type}.${c.path}`, c] as const))("%s: a rule is added with and without a static value, exports a ternary and previews", (_name, c) => {
    for (const populated of [false, true]) {
      const { doc: start, when } = base();
      let { doc, node } = place(start, c.type);
      if (populated) doc = populate(doc, node.id, c.type);
      // A field inside an object needs every object above it: start from their initial values (what "+ Set" does in the inspector).
      const segments = c.path.split(".");
      let seededAll = true;
      for (let i = 1; i < segments.length; i += 1) {
        const prefix = segments.slice(0, i).join(".");
        const at = locateNodeInProject(doc, node.id)?.node as WidgetNode;
        if (getPathValue((at as { props: unknown }).props, prefix) !== undefined) continue;
        const t = ruleTargetOf(doc, at, prefix);
        if (typeof t === "string") continue;
        const wantsCorners = t.control.kind === "radius" && ["topLeft", "topRight", "bottomRight", "bottomLeft"].includes(segments[i]);
        const seed = wantsCorners ? { topLeft: 1, topRight: 1, bottomRight: 1, bottomLeft: 1 } : ruleSeed(t, undefined);
        const tried = setNodeProp(doc, node.id, prefix, seed);
        if (tried.ok) doc = tried.doc;
        else seededAll = false;
      }
      // A radius given as one number has no corners to put rules on.
      const parentRadius = getPathValue((locateNodeInProject(doc, node.id)?.node as { props: unknown }).props, segments.slice(0, -1).join("."));
      if (["topLeft", "topRight", "bottomRight", "bottomLeft"].includes(segments[segments.length - 1]) && typeof parentRadius === "number") {
        const tried = setNodeProp(doc, node.id, segments.slice(0, -1).join("."), { topLeft: 1, topRight: 1, bottomRight: 1, bottomLeft: 1 });
        if (tried.ok) doc = tried.doc;
      }
      if (!seededAll && populated) continue; // e.g. a border and per-side borders exclude each other
      node = locateNodeInProject(doc, node.id)?.node as WidgetNode;
      const current = getPathValue((node as { props: unknown }).props, c.path);
      const target = ruleTargetOf(doc, node, c.path);
      if (typeof target === "string") throw new Error(target);
      const seed = ruleSeed(target, current, doc.theme.textStyles.map((t) => t.id));
      const tried = [...candidates(c.control, current), seed].map((value) => ({ value, result: addPropRule(doc, node.id, c.path, { when, value }) as Step }));
      const accepted = tried.filter((t) => t.result.ok);
      if (accepted.length === 0 || (!accepted.some((t) => screenSource(ok(t.result)).includes("ref.watch(flagProvider) == false ?")) && CROSS_FIELD.includes(`${c.type}.${c.path}`))) {
        // Every value is refused: only where the schema ties the property to another one (a gradient's radius needs a radial gradient).
        expect(CROSS_FIELD, `${c.type}.${c.path}: ${tried[0]?.result.error?.message}`).toContain(`${c.type}.${c.path}`);
        continue;
      }
      const changing = accepted.find((t) => screenSource(ok(t.result)).includes("ref.watch(flagProvider) == false ?"));
      const { value, result } = changing ?? accepted[0];
      const withRule = ok(result);
      // The property's own (static) value is untouched; the rule sits next to it.
      expect(getPathValue((locateNodeInProject(withRule, node.id)?.node as { props: unknown }).props, c.path)).toEqual(current);
      expect(errors(withRule)).toEqual([]);
      // With every property set, the rule's value must change what is exported (a property that depends on another one, like an icon's size
      // without an icon, only shows once that one is set). Unset properties just have to export without errors.
      if (populated && !changing) expect(DESIGN_ONLY, `${c.type}.${c.path} (value ${JSON.stringify(value)}) changes nothing in the export`).toContain(`${c.type}.${c.path}`);
      // The canvas shows the rule's value while the condition holds (variables at their initial values).
      const shown = applyPropRules(locateNodeInProject(withRule, node.id)?.node as WidgetNode, withRule.state?.variables ?? []);
      expect(getPathValue((shown as { props: unknown }).props, c.path)).toEqual(value);
    }
  });
});

/** Properties of the registry that the exporter does not print (they only matter on the canvas or are always implied). Must stay tiny. */
const DESIGN_ONLY: readonly string[] = ["VideoPlayer.autoPlay"];

/**
 * Properties the schema ties to another one, so a value that changes the export is refused while the other one has its starting value
 * (a gradient's radius needs a radial gradient; a circle cannot have a radius; a border excludes per-side borders; minLines cannot exceed
 * maxLines). The inspector shows the schema's reason; these are covered by their own tests below.
 */
const CROSS_FIELD: readonly string[] = ["Container.decoration.gradient.radius", "Container.decoration.shape", "Container.decoration.borderSides", "TextField.minLines"];

/* -------------------------------------------------------- the screen chrome */

const fieldPaths = (prefix: string, fields: readonly ObjectField[]): PathCase[] => fields.flatMap((f) => pathsOf(`${prefix}.${f.key}`, f.control));

describe("conditional values on every field of the screen chrome (generic over its descriptors)", () => {
  const specs = SCAFFOLD_PARTS;

  /** A screen with only `part` (lists with two items so a rule can address the first). */
  function chrome(part: (typeof specs)[number]["key"]): { doc: ProjectDocument; when: Condition } {
    const { doc: start, when } = base();
    const spec = specs.find((s) => s.key === part);
    if (!spec) throw new Error(part);
    const value = spec.initial() as Record<string, unknown>;
    for (const f of spec.fields) if (f.control.kind === "list" && (!Array.isArray(value[f.key]) || (value[f.key] as unknown[]).length < 2)) value[f.key] = [structuredClone(f.control.initialItem), structuredClone(f.control.initialItem)];
    if (part === "appBar") value.tabs = [{ label: "A" }, { label: "B" }];
    return { doc: ok(setScaffoldPart(start, start.screens[0].id, part, value)), when };
  }

  const cases = specs.flatMap((spec) =>
    fieldPaths(spec.key, spec.fields).concat(spec.fields.filter((f) => f.control.kind === "list").flatMap((f) => (f.control.kind === "list" ? fieldPaths(`${spec.key}.${f.key}.0`, f.control.item) : []))),
  );

  it("covers every part of the chrome", () => {
    expect(new Set(cases.map((c) => c.path.split(".")[0]))).toEqual(new Set(specs.map((s) => s.key)));
    expect(cases.length).toBeGreaterThan(60);
  });

  it.each(cases.filter((c) => controlTakesRules(c.control)).map((c) => [c.path, c] as const))("%s", (_name, c) => {
    const { doc, when } = chrome(c.path.split(".")[0] as (typeof specs)[number]["key"]);
    const screenId = doc.screens[0].id;
    const target = scaffoldRuleTarget(c.path);
    if (typeof target === "string") {
      // Only whole lists and whole parts are not values of their own.
      expect(c.control.kind === "list" || c.path.split(".").length === 1, `${c.path}: ${target}`).toBe(true);
      return;
    }
    const current = getPathValue(doc.screens[0].scaffold, c.path);
    const tried = [...candidates(c.control, current), ruleSeed(target, current, doc.theme.textStyles.map((t) => t.id))].map((value) => ({ value, result: addScaffoldRule(doc, screenId, c.path, { when, value }) as Step }));
    const accepted = tried.filter((t) => t.result.ok);
    expect(accepted.length, `${c.path}: ${tried[0]?.result.error?.message}`).toBeGreaterThan(0);
    const changing = accepted.find((t) => screenSource(ok(t.result)).includes("ref.watch(flagProvider) == false ?"));
    const { value, result } = changing ?? accepted[0];
    const withRule = ok(result);
    expect(getPathValue(withRule.screens[0].scaffold, c.path)).toEqual(current);
    expect(errors(withRule)).toEqual([]);
    if (!changing) expect(CHROME_DESIGN_ONLY, `${c.path} changes nothing in the export`).toContain(c.path);
    const shown = applyScaffoldConditions(withRule.screens[0].scaffold ?? {}, (cond) => evaluateCondition(cond, { variable: () => false }));
    if (!c.path.startsWith("bottomNav.selectedIndex")) expect(getPathValue(shown, c.path), c.path).toEqual(value);
  });
});

/** Chrome fields the exporter does not print: none today. */
const CHROME_DESIGN_ONLY: readonly string[] = [];

/* ---------------------------------------------- parameters and custom props */

describe("conditional values on component parameters and custom widget props", () => {
  it("a component instance's parameter: addressed by its key, validated by the target property, exported as a constructor argument", () => {
    const { doc: start, when } = base();
    const col = createWidgetNode("Column") as WidgetNode;
    const title = createWidgetNode("Text") as WidgetNode;
    let doc = ok(insertNode(start, { parentId: start.screens[0].root.id, node: col }));
    doc = ok(insertNode(doc, { parentId: col.id, node: title }));
    doc = ok(createComponentFromNode(doc, col.id));
    const component = doc.components[0];
    doc = ok(exposeComponentProp(doc, component.id, { nodeId: component.root.children[0].id, prop: "text" }));
    const exposed = doc.components[0].exposedProps[0];
    const instanceId = doc.screens[0].root.children[0].id;
    const instance = locateNodeInProject(doc, instanceId)?.node as WidgetNode;
    expect(typeof ruleTargetOf(doc, instance, exposed.key)).toBe("object");
    expect(typeof ruleTargetOf(doc, instance, "nope")).toBe("string");
    expect(fails(addPropRule(doc, instanceId, exposed.key, { when, value: 12 }))).toBeTruthy();
    doc = ok(addPropRule(doc, instanceId, exposed.key, { when, value: "Shown while the flag is off" }));
    const out = generateDart(doc, { project: true });
    expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const source = screenSource(doc);
    expect(source).toContain("ref.watch(flagProvider) == false ? 'Shown while the flag is off' : 'Text'");
    // The canvas applies it before expanding the instance.
    const shown = applyPropRules(locateNodeInProject(doc, instanceId)?.node as WidgetNode, doc.state?.variables ?? []);
    expect((shown as { props: { overrides: Record<string, unknown> } }).props.overrides[exposed.key]).toBe("Shown while the flag is off");
    void createInstanceNode;
  });

  it("a custom widget's prop: addressed by its key, validated by its type, exported as a constructor argument", () => {
    const { doc: start, when } = base();
    let doc = ok(addCustomWidget(start, { name: "Pill", props: [{ key: "title", type: "string", default: "x" }, { key: "count", type: "int" }, { key: "tint", type: "color", default: "#2196F3" }, { key: "content", type: "widget" }] }));
    const node = createCustomWidgetNode(customWidgetsOf(doc)[0]);
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node }));
    expect(fails(addPropRule(doc, node.id, "count", { when, value: 1.5 }))).toBeTruthy();
    expect(fails(addPropRule(doc, node.id, "content", { when, value: "x" }))).toMatch(/holds a widget/);
    doc = ok(addPropRule(doc, node.id, "title", { when, value: "Hello" }));
    doc = ok(addPropRule(doc, node.id, "count", { when, value: 3 }));
    doc = ok(addPropRule(doc, node.id, "tint", { when, value: "#FF0000" }));
    const source = screenSource(doc);
    expect(source).toContain("title: ref.watch(flagProvider) == false ? 'Hello' : 'x'");
    expect(source).toContain("count: ref.watch(flagProvider) == false ? 3 : 0");
    expect(source).toContain("tint: ref.watch(flagProvider) == false ? Color(0xFFFF0000) : Color(0xFF2196F3)");
  });
});

/* ------------------------------------------------ sample for `flutter analyze` */

it("writes a sample covering text styles, chrome items, instance parameters and icons to $RULES_DUMP_DIR (no-op otherwise)", () => {
  const out = process.env.RULES_DUMP_DIR;
  if (!out) return;
  const { doc: start, when } = base();
  let doc = ok(addVariable(start, { name: "count", type: "int", initial: 0 }));
  const count = doc.state?.variables[1].id ?? "";
  const gt = { type: "compare", left: { type: "variable", variableId: count }, op: "gt", right: { type: "value", value: 2 } } as Condition;
  const col = createWidgetNode("Column") as WidgetNode;
  doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: col }));
  const add = (type: WidgetType, props: Record<string, unknown> = {}): WidgetNode => {
    const node = { ...(createWidgetNode(type) as WidgetNode), props: { ...(createWidgetNode(type) as { props: object }).props, ...props } } as WidgetNode;
    doc = ok(insertNode(doc, { parentId: col.id, node }));
    return node;
  };
  const text = add("Text", { text: "Hello", style: { color: { hex: "#112233" } } });
  for (const [path, value] of [["style.fontSize", 28], ["style.fontWeight", 700], ["style.fontFamily", "Courier"], ["style.letterSpacing", 2], ["style.height", 2], ["style.fontStyle", "italic"], ["style.color", { hex: "#FF0000" }], ["textAlign", "center"], ["maxLines", 2], ["overflow", "fade"], ["softWrap", false], ["semanticsLabel", "x"], ["text", "Other"]] as const) {
    doc = ok(addPropRule(doc, text.id, path, { when: path === "style.fontSize" ? gt : when, value }));
  }
  const box = add("Container", { width: 100, decoration: { color: { hex: "#EEEEEE" }, borderRadius: 4, boxShadow: [{ color: { hex: "#33000000" }, offsetX: 0, offsetY: 2, blurRadius: 6, spreadRadius: 0 }] } });
  doc = ok(setNodeProp(doc, box.id, "padding", { top: 8, right: 8, bottom: 8, left: 8 }));
  for (const [path, value] of [["width", 150], ["padding", { top: 1, right: 2, bottom: 3, left: 4 }], ["padding.top", 9], ["margin", { top: 1, right: 1, bottom: 1, left: 1 }], ["alignment", "topLeft"], ["clipBehavior", "antiAlias"], ["decoration.color", { hex: "#FF00FF" }], ["decoration.borderRadius", { topLeft: 1, topRight: 2, bottomRight: 3, bottomLeft: 4 }], ["decoration.border", { width: 2, color: { hex: "#000000" } }], ["decoration.boxShadow.0.blurRadius", 12], ["decoration.gradient", { from: { hex: "#FF0000" }, to: { hex: "#0000FF" }, begin: "topLeft", end: "bottomRight" }], ["constraints.maxWidth", 200]] as const) {
    doc = ok(addPropRule(doc, box.id, path, { when, value }));
  }
  const icon = add("Icon", { icon: "star" });
  for (const [path, value] of [["icon", "home"], ["size", 40], ["color", { hex: "#FF0000" }]] as const) doc = ok(addPropRule(doc, icon.id, path, { when, value }));
  const btn = add("Button", { label: "Go", enabled: true });
  for (const [path, value] of [["label", "Stop"], ["variant", "text"], ["enabled", false], ["icon", "add"], ["iconColor", { hex: "#FF0000" }], ["backgroundColor", { hex: "#00FF00" }], ["elevation", 4], ["fontSize", 20], ["fontWeight", 700], ["borderRadius", 8], ["padding", { top: 1, right: 2, bottom: 3, left: 4 }], ["minWidth", 120]] as const) {
    doc = ok(addPropRule(doc, btn.id, path, { when, value }));
  }
  const row = add("Row", { spacing: 0 });
  for (const [path, value] of [["spacing", 8], ["mainAxisAlignment", "center"], ["crossAxisAlignment", "start"], ["mainAxisSize", "min"]] as const) doc = ok(addPropRule(doc, row.id, path, { when, value }));
  const inner = createWidgetNode("Text") as WidgetNode;
  doc = ok(insertNode(doc, { parentId: col.id, node: inner }));
  doc = ok(createComponentFromNode(doc, inner.id, "Greeting"));
  const component = doc.components[0];
  doc = ok(exposeComponentProp(doc, component.id, { nodeId: component.root.id, prop: "text" }));
  const instanceId = doc.screens[0].root.children[0].children.find((c) => c.type === "ComponentInstance")?.id ?? "";
  doc = ok(addPropRule(doc, instanceId, doc.components[0].exposedProps[0].key, { when, value: "Instance" }));
  const screenId = doc.screens[0].id;
  doc = ok(setScaffoldPart(doc, screenId, "appBar", { title: "Home", centerTitle: false, automaticallyImplyLeading: true, actions: [{ icon: "search", tooltip: "Find" }, { icon: "settings" }], tabs: [{ label: "A", icon: "star" }, { label: "B" }] }));
  doc = ok(setScaffoldPart(doc, screenId, "drawer", { title: "Menu", items: [{ icon: "home", label: "Home" }, { icon: "star", label: "Two" }] }));
  doc = ok(setScaffoldPart(doc, screenId, "bottomNav", { selectedIndex: 0, items: [{ icon: "home", label: "One" }, { icon: "search", label: "Two" }] }));
  doc = ok(setScaffoldPart(doc, screenId, "fab", { icon: "add", location: "endFloat" }));
  doc = ok(setScaffoldPart(doc, screenId, "statusBar", { icons: "auto" }));
  doc = ok(setScaffoldPart(doc, screenId, "safeArea", { top: true, bottom: true }));
  for (const [path, value] of [
    ["appBar.title", "Other"], ["appBar.centerTitle", true], ["appBar.automaticallyImplyLeading", false], ["appBar.backgroundColor", { hex: "#FF0000" }], ["appBar.elevation", 4], ["appBar.titleStyle.fontSize", 30], ["appBar.titleStyle.color", { hex: "#FF0000" }],
    ["appBar.actions.0.icon", "home"], ["appBar.actions.0.color", { hex: "#FF0000" }], ["appBar.actions.0.size", 30], ["appBar.actions.0.tooltip", "Other"], ["appBar.tabs.0.label", "Z"], ["appBar.tabs.0.icon", "home"],
    ["drawer.title", "Other"], ["drawer.items.0.label", "Z"], ["drawer.items.0.icon", "search"], ["drawer.items.1.iconColor", { hex: "#FF0000" }],
    ["bottomNav.items.0.label", "Z"], ["bottomNav.items.0.icon", "star"], ["bottomNav.items.1.selectedIcon", "home"], ["bottomNav.backgroundColor", { hex: "#FF0000" }],
    ["fab.icon", "home"], ["fab.label", "Add"], ["fab.iconSize", 30], ["fab.backgroundColor", { hex: "#FF0000" }],
    ["statusBar.icons", "dark"], ["statusBar.color", { hex: "#FF0000" }], ["safeArea.top", false], ["backgroundColor", { hex: "#EEEEEE" }],
  ] as const) {
    doc = ok(addScaffoldRule(doc, screenId, path, { when, value }));
  }
  doc = ok(setScaffoldVisibility(doc, screenId, { part: "appBar", list: "actions", index: 1 }, { when: gt, else: "remove" }));
  for (const f of generateDart(doc, { project: true }).files) {
    const p = join(out, f.path);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, f.content);
  }
});
