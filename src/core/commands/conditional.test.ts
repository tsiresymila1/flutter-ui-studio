import { describe, expect, it } from "vitest";
import { addPropRule, addScreen, addVariable, createComponentFromNode, duplicateScreen, insertNode, movePropRule, removePropRule, setNodeVisibility, setVisibilityElse, updatePropRule, deleteVariable } from "@/core/commands";
import { createProject, createWidgetNode, locateNodeInProject, parseProject, serializeProject, validateInvariants, type Condition, type ProjectDocument, type WidgetNode } from "@/core/document";
import { createHistory, pushHistory, undo, redo } from "@/core/commands";

type Step = { ok: boolean; doc?: ProjectDocument; error?: { message: string } };
const ok = (r: unknown): ProjectDocument => {
  const s = r as Step;
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const err = (r: unknown): string => {
  const s = r as Step;
  if (s.ok) throw new Error("expected a failure");
  return s.error?.message ?? "";
};
const widget = (type: "Text" | "Button" | "Column" | "Expanded" | "Row" | "Opacity", props: Record<string, unknown> = {}): WidgetNode => {
  const n = createWidgetNode(type) as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, ...props } } as WidgetNode;
};
const idOf = (d: ProjectDocument, name: string) => d.state?.variables.find((v) => v.name === name)?.id ?? "";
const eq = (d: ProjectDocument, name: string, value: string | number | boolean): Condition => ({ type: "compare", left: { type: "variable", variableId: idOf(d, name) }, op: "eq", right: { type: "value", value } });

function setup() {
  let doc = createProject("C");
  doc = ok(addVariable(doc, { name: "flag", type: "bool", initial: false }));
  doc = ok(addVariable(doc, { name: "n", type: "int", initial: 0 }));
  doc = ok(addVariable(doc, { name: "label", type: "string", initial: "" }));
  const t = widget("Text", { text: "Hi" });
  doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: t }));
  return { doc, t };
}

describe("visibility condition", () => {
  it("sets, changes the else mode and clears it, each undoable", () => {
    const { doc, t } = setup();
    const a = ok(setNodeVisibility(doc, t.id, { when: eq(doc, "flag", true), else: "remove" }));
    expect(locateNodeInProject(a, t.id)?.node.visibleWhen?.else).toBe("remove");
    const b = ok(setVisibilityElse(a, t.id, "keepSpace"));
    expect(locateNodeInProject(b, t.id)?.node.visibleWhen?.else).toBe("keepSpace");
    const c = ok(setNodeVisibility(b, t.id, undefined));
    expect(locateNodeInProject(c, t.id)?.node.visibleWhen).toBeUndefined();
    // history
    let h = createHistory(doc);
    h = pushHistory(h, a, { label: "x" });
    expect(locateNodeInProject(h.present, t.id)?.node.visibleWhen).toBeDefined();
    h = undo(h);
    expect(locateNodeInProject(h.present, t.id)?.node.visibleWhen).toBeUndefined();
    h = redo(h);
    expect(locateNodeInProject(h.present, t.id)?.node.visibleWhen).toBeDefined();
  });

  it("rejects unknown variables, incomparable types, and operands that only exist in flows", () => {
    const { doc, t } = setup();
    expect(err(setNodeVisibility(doc, t.id, { when: { type: "compare", left: { type: "variable", variableId: "nope" }, op: "eq", right: { type: "value", value: 1 } }, else: "remove" }))).toMatch(/unknown variable/);
    expect(err(setNodeVisibility(doc, t.id, { when: { type: "compare", left: { type: "variable", variableId: idOf(doc, "flag") }, op: "lt", right: { type: "value", value: 1 } }, else: "remove" }))).toMatch(/Cannot compare/);
    expect(err(setNodeVisibility(doc, t.id, { when: { type: "compare", left: { type: "event" }, op: "eq", right: { type: "value", value: 1 } }, else: "remove" }))).toMatch(/only compare variables/);
    expect(err(setNodeVisibility(doc, t.id, { when: { type: "compare", left: { type: "output", name: "r" }, op: "eq", right: { type: "value", value: 1 } }, else: "remove" }))).toMatch(/only compare variables/);
  });

  it("applies the flow scope rules: a screen variable only in its own screen, a component sees app scope only", () => {
    const { doc: start, t } = setup();
    let doc = start;
    doc = ok(addScreen(doc, { name: "Other" }));
    const other = doc.screens[1];
    doc = ok(addVariable(doc, { name: "local", type: "bool", initial: true, scope: { type: "screen", screenId: other.id } }));
    expect(err(setNodeVisibility(doc, t.id, { when: eq(doc, "local", true), else: "remove" }))).toMatch(/another screen/);
    const own = widget("Text", { text: "own" });
    doc = ok(insertNode(doc, { parentId: other.root.id, node: own }));
    expect(ok(setNodeVisibility(doc, own.id, { when: eq(doc, "local", true), else: "remove" }))).toBeTruthy();
    // inside a component: a screen-scoped variable is not visible
    const comp = widget("Column");
    doc = ok(insertNode(doc, { parentId: other.root.id, node: comp }));
    const inner = widget("Text", { text: "in" });
    doc = ok(insertNode(doc, { parentId: comp.id, node: inner }));
    doc = ok(createComponentFromNode(doc, comp.id, "Box"));
    const component = doc.components[0];
    const innerId = component.root.children[0].id;
    expect(err(setNodeVisibility(doc, innerId, { when: eq(doc, "local", true), else: "remove" }))).toMatch(/screen/);
    expect(ok(setNodeVisibility(doc, innerId, { when: eq(doc, "flag", true), else: "remove" }))).toBeTruthy();
  });

  it("only lets widgets that must stay a direct child be removed, not kept as space", () => {
    let { doc } = setup();
    const row = widget("Row");
    const ex = widget("Expanded");
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: row }));
    doc = ok(insertNode(doc, { parentId: row.id, node: ex }));
    expect(err(setNodeVisibility(doc, ex.id, { when: eq(doc, "flag", true), else: "keepSpace" }))).toMatch(/direct child/);
    expect(ok(setNodeVisibility(doc, ex.id, { when: eq(doc, "flag", true), else: "remove" }))).toBeTruthy();
  });

  it("blocks deleting a variable a condition reads, and follows a duplicated screen's variables", () => {
    const { doc: start, t } = setup();
    let doc = start;
    doc = ok(setNodeVisibility(doc, t.id, { when: eq(doc, "flag", true), else: "remove" }));
    expect(err(deleteVariable(doc, idOf(doc, "flag")))).toMatch(/in use|used/i);
  });

  it("survives save and load (serialize, parse) and stays valid", () => {
    const { doc: start, t } = setup();
    let doc = start;
    doc = ok(setNodeVisibility(doc, t.id, { when: { type: "and", items: [eq(doc, "flag", true), eq(doc, "n", 3)] }, else: "keepSpace" }));
    doc = ok(addPropRule(doc, t.id, "text", { when: eq(doc, "n", 1), value: "One" }));
    const parsed = parseProject(JSON.parse(JSON.stringify(serializeProject(doc))));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const node = locateNodeInProject(parsed.value, t.id)?.node;
    expect(node?.visibleWhen?.else).toBe("keepSpace");
    expect(node?.propRules?.text).toHaveLength(1);
    expect(validateInvariants(parsed.value)).toEqual([]);
  });

  it("parse rejects a malformed condition", () => {
    const { doc, t } = setup();
    const raw = JSON.parse(JSON.stringify(serializeProject(ok(setNodeVisibility(doc, t.id, { when: eq(doc, "flag", true), else: "remove" }))))) as { screens: { root: { children: { visibleWhen: unknown }[] } }[] };
    raw.screens[0].root.children[0].visibleWhen = { when: { type: "bogus" }, else: "remove" };
    expect(parseProject(raw).ok).toBe(false);
  });
});

describe("prop rules", () => {
  it("adds, edits, reorders and removes rules", () => {
    const { doc, t } = setup();
    let d = ok(addPropRule(doc, t.id, "text", { when: eq(doc, "n", 1), value: "One" }));
    d = ok(addPropRule(d, t.id, "text", { when: eq(d, "n", 2), value: "Two" }));
    expect(locateNodeInProject(d, t.id)?.node.propRules?.text.map((r) => r.value)).toEqual(["One", "Two"]);
    d = ok(movePropRule(d, t.id, "text", 1, -1));
    expect(locateNodeInProject(d, t.id)?.node.propRules?.text.map((r) => r.value)).toEqual(["Two", "One"]);
    d = ok(updatePropRule(d, t.id, "text", 0, { value: "Deux" }));
    expect(locateNodeInProject(d, t.id)?.node.propRules?.text[0].value).toBe("Deux");
    d = ok(updatePropRule(d, t.id, "text", 0, { when: eq(d, "n", 9) }));
    expect((locateNodeInProject(d, t.id)?.node.propRules?.text[0].when as { right: { value: number } }).right.value).toBe(9);
    d = ok(removePropRule(d, t.id, "text", 0));
    d = ok(removePropRule(d, t.id, "text", 0));
    expect(locateNodeInProject(d, t.id)?.node.propRules).toBeUndefined();
    expect(err(movePropRule(d, t.id, "text", 0, -1))).toMatch(/does not move|cannot move/);
  });

  it("is generic over the property descriptors: any value property, but not actions", () => {
    let { doc } = setup();
    const b = widget("Button", { label: "Go", enabled: true });
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: b }));
    const rule = (value: unknown) => ({ when: eq(doc, "flag", true), value });
    expect(ok(addPropRule(doc, b.id, "label", rule("Stop")))).toBeTruthy();
    expect(ok(addPropRule(doc, b.id, "enabled", rule(false)))).toBeTruthy();
    expect(ok(addPropRule(doc, b.id, "backgroundColor", rule({ hex: "#112233" })))).toBeTruthy();
    expect(err(addPropRule(doc, b.id, "onPressed", rule({ type: "back" })))).toMatch(/cannot change with conditions/);
    // Choices (enums) change with conditions too; the value is checked against the schema.
    expect(ok(addPropRule(doc, b.id, "variant", rule("text")))).toBeTruthy();
    expect(err(addPropRule(doc, b.id, "variant", rule("huge")))).toBeTruthy();
    expect(err(addPropRule(doc, b.id, "nope", rule(1)))).toMatch(/not an editable property/);
  });

  it("checks the value against the property: type, range and color tokens", () => {
    let { doc } = setup();
    const o = widget("Opacity", { opacity: 1 });
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: o }));
    const rule = (value: unknown) => ({ when: eq(doc, "flag", true), value });
    expect(ok(addPropRule(doc, o.id, "opacity", rule(0.3)))).toBeTruthy();
    expect(err(addPropRule(doc, o.id, "opacity", rule(2)))).toBeTruthy();
    expect(err(addPropRule(doc, o.id, "opacity", rule("half")))).toBeTruthy();
    const b = widget("Button", { label: "Go", enabled: true });
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: b }));
    expect(err(addPropRule(doc, b.id, "backgroundColor", { when: eq(doc, "flag", true), value: { tokenId: "missing" } }))).toMatch(/unknown color token/);
  });

  it("limits the number of rules per property", () => {
    const { doc, t } = setup();
    let d = doc;
    for (let i = 0; i < 8; i += 1) d = ok(addPropRule(d, t.id, "text", { when: eq(d, "n", i), value: String(i) }));
    expect(err(addPropRule(d, t.id, "text", { when: eq(d, "n", 99), value: "x" }))).toMatch(/At most 8/);
  });

  it("keeps conditions when a screen is duplicated, pointing them at the copy's own variables", () => {
    const { doc: start, t } = setup();
    let doc = start;
    const screenId = doc.screens[0].id;
    doc = ok(addVariable(doc, { name: "mine", type: "bool", initial: true, scope: { type: "screen", screenId } }));
    doc = ok(setNodeVisibility(doc, t.id, { when: eq(doc, "mine", true), else: "remove" }));
    const copy = ok(duplicateScreen(doc, screenId));
    expect(validateInvariants(copy)).toEqual([]);
    const copied = copy.screens[1].root.children[0];
    const copyVar = copy.state?.variables.find((v) => v.scope.type === "screen" && v.scope.screenId === copy.screens[1].id)?.id;
    expect((copied.visibleWhen?.when as { left: { variableId: string } }).left.variableId).toBe(copyVar);
  });
});
