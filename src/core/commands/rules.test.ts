import { describe, expect, it } from "vitest";
import {
  addCustomWidget,
  addPropRule,
  addScaffoldRule,
  addVariable,
  clearPropRules,
  clearScaffoldRules,
  createComponentFromNode,
  createCustomWidgetNode,
  createHistory,
  deleteVariable,
  exposeComponentProp,
  insertNode,
  moveScaffoldRule,
  pushHistory,
  redo,
  removeScaffoldRule,
  setNodeProp,
  setScaffoldPart,
  undo,
  unexposeComponentProp,
  updateComponentParam,
  updateCustomWidget,
  updateScaffoldRule,
} from "@/core/commands";
import {
  applyRules,
  createProject,
  createWidgetNode,
  customWidgetsOf,
  locateNodeInProject,
  parseProject,
  reindexRules,
  resolveRulePath,
  serializeProject,
  validateInvariants,
  getWidgetDefinition,
  type Condition,
  type ProjectDocument,
  type WidgetNode,
} from "@/core/document";

type Step = { ok: boolean; doc?: ProjectDocument; error?: { message: string } };
const ok = (r: unknown): ProjectDocument => {
  const s = r as Step;
  if (!s.ok || !s.doc) throw new Error(s.error?.message ?? "failed");
  return s.doc;
};
const err = (r: unknown): string => {
  const s = r as Step;
  if (s.ok) throw new Error("expected a failure");
  return s.error?.message ?? "";
};

function setup() {
  let doc = createProject("Rules");
  doc = ok(addVariable(doc, { name: "flag", type: "bool", initial: false }));
  const when: Condition = { type: "compare", left: { type: "variable", variableId: doc.state?.variables[0].id ?? "" }, op: "eq", right: { type: "value", value: true } };
  return { doc, when };
}
const place = (doc: ProjectDocument, type: "Container" | "Text" | "Column", props: Record<string, unknown> = {}) => {
  const base = createWidgetNode(type) as WidgetNode;
  const node = { ...base, props: { ...(base as { props: object }).props, ...props } } as WidgetNode;
  return { doc: ok(insertNode(doc, { parentId: doc.screens[0].root.id, node })), id: node.id };
};
const rulesOf = (doc: ProjectDocument, id: string) => locateNodeInProject(doc, id)?.node.propRules;

const SHADOW = { color: { hex: "#33000000" }, offsetX: 0, offsetY: 2, blurRadius: 6, spreadRadius: 0 };

describe("rule paths", () => {
  it("resolves a path inside objects, lists, edge-inset sides and radius corners, and refuses what is not there", () => {
    const props = getWidgetDefinition("Container").properties;
    expect(resolveRulePath(props, "padding")?.control.kind).toBe("edgeInsets");
    expect(resolveRulePath(props, "padding.top")?.control).toMatchObject({ kind: "number", min: 0 });
    expect(resolveRulePath(props, "padding.middle")).toBeNull();
    expect(resolveRulePath(props, "decoration.border.width")?.control.kind).toBe("number");
    expect(resolveRulePath(props, "decoration.borderRadius.topLeft")?.control.kind).toBe("number");
    expect(resolveRulePath(props, "decoration.boxShadow.2.blurRadius")?.control.kind).toBe("number");
    expect(resolveRulePath(props, "decoration.boxShadow.blurRadius")).toBeNull();
    expect(resolveRulePath(props, "nope")).toBeNull();
  });

  it("moves rules with their list items when one is removed", () => {
    const rules = { "a.2.x": [{ when: { type: "and", items: [] } as unknown as Condition, value: 1 }], "a.0.x": [{ when: { type: "and", items: [] } as unknown as Condition, value: 2 }], "a.1.x": [{ when: { type: "and", items: [] } as unknown as Condition, value: 3 }] };
    const before = { a: [{ x: "p" }, { x: "q" }, { x: "r" }] };
    const after = { a: [{ x: "p" }, { x: "r" }] };
    const moved = reindexRules(rules, before, after);
    expect(Object.keys(moved).sort()).toEqual(["a.0.x", "a.1.x"]);
    expect(moved["a.1.x"][0].value).toBe(1);
    expect(moved["a.0.x"][0].value).toBe(2);
  });

  it("applies the first matching rule of each path, creating the path when the value is unset", () => {
    const hold = (c: Condition) => (c as { right: { value: number } }).right.value === 1;
    const c = (n: number) => ({ type: "compare", left: { type: "value", value: 0 }, op: "eq", right: { type: "value", value: n } }) as Condition;
    const out = applyRules({ style: { color: "k" } }, { "style.fontSize": [{ when: c(2), value: 9 }, { when: c(1), value: 20 }, { when: c(1), value: 30 }], "style.color": [{ when: c(5), value: "z" }] }, hold);
    expect(out).toEqual({ style: { color: "k", fontSize: 20 } });
    const same = { a: 1 };
    expect(applyRules(same, { a: [{ when: c(3), value: 2 }] }, hold)).toBe(same);
  });
});

describe("conditional values on a widget's properties", () => {
  it("adds a rule on a nested property that is not set, keeps the static value untouched and survives a save", () => {
    const { doc: start, when } = setup();
    const { doc: placed, id } = place(start, "Text", { text: "Hi" });
    const doc = ok(addPropRule(placed, id, "style.fontSize", { when, value: 30 }));
    expect(rulesOf(doc, id)?.["style.fontSize"]).toHaveLength(1);
    expect((locateNodeInProject(doc, id)?.node as { props: { style?: unknown } }).props.style).toBeUndefined();
    expect(validateInvariants(doc)).toEqual([]);
    const reparsed = parseProject(JSON.parse(JSON.stringify(serializeProject(doc))));
    expect(reparsed.ok).toBe(true);
    if (reparsed.ok) expect(rulesOf(reparsed.value, id)?.["style.fontSize"][0].value).toBe(30);
  });

  it("is undone and redone as one step each", () => {
    const { doc: start, when } = setup();
    const { doc: placed, id } = place(start, "Text", { text: "Hi" });
    let h = createHistory(placed);
    const added = addPropRule(placed, id, "textAlign", { when, value: "center" });
    if (!added.ok) throw new Error(added.error.message);
    h = pushHistory(h, added.doc, added.meta);
    expect(rulesOf(h.present, id)?.textAlign).toHaveLength(1);
    h = undo(h);
    expect(rulesOf(h.present, id)).toBeUndefined();
    h = redo(h);
    expect(rulesOf(h.present, id)?.textAlign).toHaveLength(1);
  });

  it("clears every rule of a property back to a fixed value", () => {
    const { doc: start, when } = setup();
    const { doc: placed, id } = place(start, "Text", { text: "Hi" });
    let doc = ok(addPropRule(placed, id, "maxLines", { when, value: 2 }));
    doc = ok(addPropRule(doc, id, "maxLines", { when, value: 3 }));
    doc = ok(addPropRule(doc, id, "textAlign", { when, value: "right" }));
    doc = ok(clearPropRules(doc, id, "maxLines"));
    expect(Object.keys(rulesOf(doc, id) ?? {})).toEqual(["textAlign"]);
  });

  it("keeps a rule with its list item when another item is removed, and drops it with its own item", () => {
    const { doc: start, when } = setup();
    const { doc: placed, id } = place(start, "Container", { decoration: { boxShadow: [SHADOW, { ...SHADOW, blurRadius: 9 }] } });
    let doc = ok(addPropRule(placed, id, "decoration.boxShadow.1.blurRadius", { when, value: 20 }));
    doc = ok(setNodeProp(doc, id, "decoration.boxShadow", [{ ...SHADOW, blurRadius: 9 }]));
    expect(Object.keys(rulesOf(doc, id) ?? {})).toEqual(["decoration.boxShadow.0.blurRadius"]);
    doc = ok(setNodeProp(doc, id, "decoration.boxShadow", undefined));
    expect(rulesOf(doc, id)).toBeUndefined();
    expect(validateInvariants(doc)).toEqual([]);
  });

  it("drops a rule that no longer fits when the object around it changes (no error, no stale rule)", () => {
    const { doc: start, when } = setup();
    const { doc: placed, id } = place(start, "Container", { decoration: { border: { width: 1, color: { hex: "#000000" } } } });
    let doc = ok(addPropRule(placed, id, "decoration.border.width", { when, value: 4 }));
    expect(rulesOf(doc, id)).toBeDefined();
    doc = ok(setNodeProp(doc, id, "decoration.border", undefined));
    expect(rulesOf(doc, id)).toBeUndefined();
    expect(validateInvariants(doc)).toEqual([]);
  });

  it("refuses actions, unknown paths and values the widget does not accept", () => {
    const { doc: start, when } = setup();
    const { doc: placed, id } = place(start, "Text", { text: "Hi" });
    expect(err(addPropRule(placed, id, "onTap", { when, value: { type: "back" } }))).toMatch(/cannot change with conditions/);
    expect(err(addPropRule(placed, id, "style.nope", { when, value: 1 }))).toMatch(/not an editable property/);
    expect(err(addPropRule(placed, id, "maxLines", { when, value: 0 }))).toBeTruthy();
    expect(err(addPropRule(placed, id, "textAlign", { when, value: "diagonal" }))).toBeTruthy();
  });
});

describe("conditional values on the screen chrome", () => {
  function chrome() {
    const { doc: start, when } = setup();
    const screenId = start.screens[0].id;
    let doc = ok(setScaffoldPart(start, screenId, "appBar", { title: "Home", centerTitle: false, automaticallyImplyLeading: true, actions: [{ icon: "search" }, { icon: "settings" }] }));
    doc = ok(setScaffoldPart(doc, screenId, "fab", { icon: "add", location: "endFloat" }));
    return { doc, screenId, when };
  }

  it("adds, edits, reorders, removes and clears rules on an item field and on the title, with undo", () => {
    const { doc: start, screenId, when } = chrome();
    let h = createHistory(start);
    const step = (r: ReturnType<typeof addScaffoldRule>) => {
      if (!r.ok) throw new Error(r.error.message);
      h = pushHistory(h, r.doc, r.meta);
    };
    step(addScaffoldRule(h.present, screenId, "appBar.actions.1.color", { when, value: { hex: "#FF0000" } }));
    step(addScaffoldRule(h.present, screenId, "appBar.actions.1.color", { when, value: { hex: "#00FF00" } }));
    step(addScaffoldRule(h.present, screenId, "appBar.title", { when, value: "Welcome" }));
    expect(h.present.screens[0].scaffold?.propRules?.["appBar.actions.1.color"]).toHaveLength(2);
    step(moveScaffoldRule(h.present, screenId, "appBar.actions.1.color", 1, -1));
    expect((h.present.screens[0].scaffold?.propRules?.["appBar.actions.1.color"][0].value as { hex: string }).hex).toBe("#00FF00");
    step(updateScaffoldRule(h.present, screenId, "appBar.title", 0, { value: "Hi again" }));
    expect(h.present.screens[0].scaffold?.propRules?.["appBar.title"][0].value).toBe("Hi again");
    step(removeScaffoldRule(h.present, screenId, "appBar.actions.1.color", 0));
    expect(h.present.screens[0].scaffold?.propRules?.["appBar.actions.1.color"]).toHaveLength(1);
    step(clearScaffoldRules(h.present, screenId, "appBar.actions.1.color"));
    expect(Object.keys(h.present.screens[0].scaffold?.propRules ?? {})).toEqual(["appBar.title"]);
    h = undo(h);
    expect(Object.keys(h.present.screens[0].scaffold?.propRules ?? {}).sort()).toEqual(["appBar.actions.1.color", "appBar.title"]);
    expect(validateInvariants(h.present)).toEqual([]);
  });

  it("follows an item when another is removed and goes with a removed part", () => {
    const { doc: start, screenId, when } = chrome();
    let doc = ok(addScaffoldRule(start, screenId, "appBar.actions.1.tooltip", { when, value: "Settings now" }));
    doc = ok(addScaffoldRule(doc, screenId, "fab.label", { when, value: "Go" }));
    const appBar = doc.screens[0].scaffold?.appBar;
    doc = ok(setScaffoldPart(doc, screenId, "appBar", { ...appBar, actions: [{ icon: "settings" }] }));
    expect(Object.keys(doc.screens[0].scaffold?.propRules ?? {}).sort()).toEqual(["appBar.actions.0.tooltip", "fab.label"]);
    doc = ok(setScaffoldPart(doc, screenId, "fab", undefined));
    expect(Object.keys(doc.screens[0].scaffold?.propRules ?? {})).toEqual(["appBar.actions.0.tooltip"]);
    doc = ok(setScaffoldPart(doc, screenId, "appBar", undefined));
    expect(doc.screens[0].scaffold?.propRules).toBeUndefined();
  });

  it("refuses actions, whole parts, unknown fields, wrong values and unknown variables", () => {
    const { doc, screenId, when } = chrome();
    expect(err(addScaffoldRule(doc, screenId, "appBar.actions.0.onPressed", { when, value: { type: "back" } }))).toMatch(/cannot change with conditions/);
    expect(err(addScaffoldRule(doc, screenId, "appBar", { when, value: {} }))).toMatch(/whole part/);
    expect(err(addScaffoldRule(doc, screenId, "appBar.nope", { when, value: 1 }))).toMatch(/not an editable field/);
    expect(err(addScaffoldRule(doc, screenId, "appBar.elevation", { when, value: -1 }))).toBeTruthy();
    expect(err(addScaffoldRule(doc, screenId, "fab.location", { when, value: "endDocked" }))).toMatch(/bottom app bar/);
    const stranger: Condition = { type: "compare", left: { type: "variable", variableId: "var_missing" }, op: "eq", right: { type: "value", value: true } };
    expect(err(addScaffoldRule(doc, screenId, "appBar.title", { when: stranger, value: "x" }))).toMatch(/variable/i);
  });

  it("keeps a variable that only a rule reads from being deleted", () => {
    const { doc, screenId, when } = chrome();
    const withRule = ok(addScaffoldRule(doc, screenId, "appBar.title", { when, value: "x" }));
    expect(err(deleteVariable(withRule, withRule.state?.variables[0].id ?? ""))).toMatch(/used/);
  });
});

describe("conditional values on component parameters and custom widget props", () => {
  it("follow a parameter that is renamed and go when it is removed", () => {
    const { doc: start, when } = setup();
    const col = place(start, "Column");
    const text = ok(insertNode(col.doc, { parentId: col.id, node: createWidgetNode("Text") as WidgetNode }));
    let doc = ok(createComponentFromNode(text, col.id, "Card2"));
    const component = doc.components[0];
    doc = ok(exposeComponentProp(doc, component.id, { nodeId: component.root.children[0].id, prop: "text" }));
    const key = doc.components[0].exposedProps[0].key;
    const instanceId = doc.screens[0].root.children[0].id;
    doc = ok(addPropRule(doc, instanceId, key, { when, value: "Shown" }));
    doc = ok(updateComponentParam(doc, component.id, key, { key: "heading" }));
    expect(Object.keys(rulesOf(doc, instanceId) ?? {})).toEqual(["heading"]);
    expect(validateInvariants(doc)).toEqual([]);
    doc = ok(unexposeComponentProp(doc, component.id, "heading"));
    expect(rulesOf(doc, instanceId)).toBeUndefined();
    expect(validateInvariants(doc)).toEqual([]);
  });

  it("go when a custom widget's prop is removed or changes type", () => {
    const { doc: start, when } = setup();
    let doc = ok(addCustomWidget(start, { name: "Pill", props: [{ key: "title", type: "string", default: "x" }, { key: "size", type: "int" }] }));
    const node = createCustomWidgetNode(customWidgetsOf(doc)[0]);
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node }));
    doc = ok(addPropRule(doc, node.id, "title", { when, value: "y" }));
    doc = ok(addPropRule(doc, node.id, "size", { when, value: 4 }));
    doc = ok(updateCustomWidget(doc, customWidgetsOf(doc)[0].id, { props: [{ key: "title", type: "string", default: "x" }, { key: "size", type: "string" }] }));
    expect(Object.keys(rulesOf(doc, node.id) ?? {})).toEqual(["title"]);
    doc = ok(updateCustomWidget(doc, customWidgetsOf(doc)[0].id, { props: [{ key: "other", type: "bool" }] }));
    expect(rulesOf(doc, node.id)).toBeUndefined();
    expect(validateInvariants(doc)).toEqual([]);
  });
});
