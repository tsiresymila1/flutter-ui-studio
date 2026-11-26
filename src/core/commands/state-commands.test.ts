import { describe, expect, it } from "vitest";
import { createProject, createWidgetNode, validateInvariants, type ProjectDocument, type WidgetNode } from "@/core/document";
import { addScreen, addVariable, createComponentFromNode, deleteComponent, deleteNode as deleteNodeCmd, deleteScreen, deleteVariable, detachInstance, duplicateScreen, insertNode, moveNode, setNodeProp, updateVariable } from "./index";

function ok(r: { ok: boolean } & Record<string, unknown>): ProjectDocument {
  if (!r.ok) throw new Error(JSON.stringify((r as { error?: unknown }).error));
  return (r as unknown as { doc: ProjectDocument }).doc;
}
const rootId = (d: ProjectDocument, i = 0) => d.screens[i].root.id;
function add(doc: ProjectDocument, type: "Switch" | "TextField" | "Text" | "Button", props: Record<string, unknown> = {}, parent = rootId(doc)) {
  const n = createWidgetNode(type) as WidgetNode;
  const node = { ...n, props: { ...(n as { props: object }).props, ...props } } as WidgetNode;
  return { doc: ok(insertNode(doc, { parentId: parent, node })), id: node.id };
}
const idOf = (d: ProjectDocument, name: string) => d.state?.variables.find((v) => v.name === name)?.id ?? "";

describe("variable commands", () => {
  it("adds, renames (rewriting {{state.x}}), edits and deletes a variable", () => {
    let doc = ok(addVariable(createProject("S"), { name: "userName", type: "string", initial: "Ana" }));
    expect(doc.state?.variables[0]).toMatchObject({ name: "userName", type: "string", initial: "Ana", scope: { type: "app" } });
    const text = add(doc, "Text", { text: "Hi {{state.userName}}" });
    doc = text.doc;
    doc = ok(updateVariable(doc, idOf(doc, "userName"), { name: "firstName" }));
    expect((doc.screens[0].root.children[0] as { props: { text: string } }).props.text).toBe("Hi {{state.firstName}}");
    doc = ok(updateVariable(doc, idOf(doc, "firstName"), { initial: "Bea" }));
    expect(doc.state?.variables[0].initial).toBe("Bea");
    expect(deleteVariable(doc, idOf(doc, "firstName"))).toMatchObject({ ok: false, error: { code: "in-use" } });
    const cleared = ok(setNodeProp(doc, text.id, "text", "Hi"));
    expect(ok(deleteVariable(cleared, idOf(cleared, "firstName"))).state?.variables).toEqual([]);
    expect(validateInvariants(doc)).toEqual([]);
  });

  it("rejects bad names, duplicates, wrong initial values and type changes of used variables", () => {
    const doc = ok(addVariable(createProject("S"), { name: "enabled", type: "bool" }));
    expect(addVariable(doc, { name: "On", type: "bool" })).toMatchObject({ ok: false });
    expect(addVariable(doc, { name: "class", type: "string" })).toMatchObject({ ok: false });
    expect(addVariable(doc, { name: "enabled", type: "bool" })).toMatchObject({ ok: false, error: { message: expect.stringContaining("already exists") } });
    expect(addVariable(doc, { name: "n", type: "int", initial: 1.5 })).toMatchObject({ ok: false });
    const bound = add(doc, "Switch", { valueVariable: idOf(doc, "enabled") });
    expect(updateVariable(bound.doc, idOf(bound.doc, "enabled"), { type: "string", initial: "" })).toMatchObject({ ok: false, error: { code: "in-use" } });
    expect(updateVariable(doc, idOf(doc, "enabled"), { type: "string" })).toMatchObject({ ok: false });
    expect(updateVariable(doc, idOf(doc, "enabled"), { type: "string", initial: "x" })).toMatchObject({ ok: true });
  });

  it("refuses a binding of the wrong type or an unknown variable", () => {
    const doc = ok(addVariable(createProject("S"), { name: "label", type: "string" }));
    const sw = add(doc, "Switch");
    expect(setNodeProp(sw.doc, sw.id, "valueVariable", idOf(doc, "label"))).toMatchObject({ ok: false, error: { code: "invalid-reference" } });
    expect(setNodeProp(sw.doc, sw.id, "valueVariable", "var_nope")).toMatchObject({ ok: false });
    const field = add(sw.doc, "TextField");
    expect(setNodeProp(field.doc, field.id, "valueVariable", idOf(doc, "label"))).toMatchObject({ ok: true });
  });

  it("counts set actions and variable arguments as uses", () => {
    let doc = ok(addVariable(createProject("S"), { name: "count", type: "int" }));
    const btn = add(doc, "Button", { onPressed: { type: "set", variableId: idOf(doc, "count"), value: 1 } });
    doc = btn.doc;
    expect(deleteVariable(doc, idOf(doc, "count"))).toMatchObject({ ok: false, error: { code: "in-use" } });
    expect(setNodeProp(doc, btn.id, "onPressed", { type: "set", variableId: idOf(doc, "count"), value: "x" })).toMatchObject({ ok: false });
    expect(setNodeProp(doc, btn.id, "onPressed", { type: "call", name: "go", args: [{ type: "variable", variableId: idOf(doc, "count") }] })).toMatchObject({ ok: true });
  });
});

describe("screen scope", () => {
  const withTwoScreens = () => {
    let doc = ok(addScreen(createProject("S"), { name: "Two" }));
    doc = ok(addVariable(doc, { name: "draft", type: "string", scope: { type: "screen", screenId: doc.screens[1].id } }));
    return doc;
  };

  it("lets only its own screen use the variable and keeps components and moves honest", () => {
    const doc = withTwoScreens();
    const draft = idOf(doc, "draft");
    const here = add(doc, "TextField", {}, rootId(doc, 0));
    expect(setNodeProp(here.doc, here.id, "valueVariable", draft)).toMatchObject({ ok: false });
    const there = add(doc, "TextField", { valueVariable: draft }, rootId(doc, 1));
    expect(createComponentFromNode(there.doc, there.id)).toMatchObject({ ok: false, error: { code: "invalid-reference" } });
    expect(moveNode(there.doc, { nodeId: there.id, newParentId: rootId(there.doc, 0), index: 0 })).toMatchObject({ ok: false });
  });

  it("deleting the screen removes its variables; duplicating it clones them", () => {
    const doc = withTwoScreens();
    const there = add(doc, "TextField", { valueVariable: idOf(doc, "draft") }, rootId(doc, 1));
    const text = add(there.doc, "Text", { text: "{{state.draft}}" }, rootId(doc, 1));
    const dup = ok(duplicateScreen(text.doc, doc.screens[1].id));
    expect(dup.state?.variables.map((v) => v.name)).toEqual(["draft", "draftCopy"]);
    expect(validateInvariants(dup)).toEqual([]);
    const copyScreen = dup.screens[2];
    expect((copyScreen.root.children[1] as { props: { text: string } }).props.text).toBe("{{state.draftCopy}}");
    const removed = ok(deleteScreen(dup, doc.screens[1].id));
    expect(removed.state?.variables.map((v) => v.name)).toEqual(["draftCopy"]);
    expect(validateInvariants(removed)).toEqual([]);
  });
});

describe("component scope", () => {
  const withComponent = () => {
    let doc = createProject("C");
    const col = createWidgetNode("Column");
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: col }));
    const field = createWidgetNode("TextField");
    doc = ok(insertNode(doc, { parentId: col.id, node: field }));
    doc = ok(createComponentFromNode(doc, col.id, "Counter"));
    const component = doc.components[0];
    doc = ok(addVariable(doc, { name: "taps", type: "int", scope: { type: "component", componentId: component.id } }));
    doc = ok(addVariable(doc, { name: "label", type: "string" }));
    return { doc, component, fieldId: field.id };
  };

  it("lets only that component use its variable, and refuses a screen or another scope", () => {
    const { doc, component, fieldId } = withComponent();
    const taps = idOf(doc, "taps");
    // the field lives in the component and takes a string variable: use a text one scoped to the component
    const text = ok(addVariable(doc, { name: "note", type: "string", scope: { type: "component", componentId: component.id } }));
    expect(setNodeProp(text, fieldId, "valueVariable", idOf(text, "note"))).toMatchObject({ ok: true });
    // a screen widget cannot bind to it
    const onScreen = ok(insertNode(text, { parentId: text.screens[0].root.id, node: { ...createWidgetNode("TextField") } }));
    const screenField = onScreen.screens[0].root.children.at(-1)?.id ?? "";
    expect(setNodeProp(onScreen, screenField, "valueVariable", idOf(text, "note"))).toMatchObject({ ok: false });
    expect(taps).not.toBe("");
    // a component can still use a global variable
    expect(setNodeProp(text, fieldId, "valueVariable", idOf(text, "label"))).toMatchObject({ ok: true });
    expect(validateInvariants(text)).toEqual([]);
  });

  it("deleting the component removes its variables; detaching an instance that uses them is refused", () => {
    const { doc, component, fieldId } = withComponent();
    const note = ok(addVariable(doc, { name: "note", type: "string", scope: { type: "component", componentId: component.id } }));
    const used = ok(setNodeProp(note, fieldId, "valueVariable", idOf(note, "note")));
    const instance = used.screens[0].root.children[0];
    expect(detachInstance(used, instance.id)).toMatchObject({ ok: false, error: { code: "invalid-reference" } });
    const without = ok(deleteNodeCmd(used, instance.id));
    const gone = ok(deleteComponent(ok(setNodeProp(without, fieldId, "valueVariable", undefined)), component.id));
    expect(gone.state?.variables.map((v) => v.name)).toEqual(["label"]);
    expect(validateInvariants(gone)).toEqual([]);
  });

  it("rejects a scope that points at a missing component", () => {
    const { doc } = withComponent();
    expect(addVariable(doc, { name: "x", type: "int", scope: { type: "component", componentId: "cmp_missing" } })).toMatchObject({ ok: false });
  });
});
