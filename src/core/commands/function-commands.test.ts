import { describe, expect, it } from "vitest";
import { createProject, createWidgetNode, functionsOf, validateInvariants, type ProjectDocument, type WidgetNode } from "@/core/document";
import { addFunction, addVariable, deleteFunction, insertNode, renameFunction, setScaffoldPart, updateFunction } from "./index";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const btn = (name: string): WidgetNode => {
  const n = createWidgetNode("Button") as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, onPressed: { type: "call", name } } } as WidgetNode;
};
const first = (d: ProjectDocument) => functionsOf(d)[0];

describe("function commands", () => {
  it("adds a function with a TODO body, updates body and imports (coalesced), and deletes it", () => {
    let doc = ok(addFunction(createProject("F"), { name: "onLogin" }));
    expect(first(doc)).toMatchObject({ name: "onLogin", body: "// TODO: implement onLogin\n" });
    const r = updateFunction(doc, first(doc).id, { body: "print('hi');", imports: ["dart:async"] });
    expect(r).toMatchObject({ ok: true, meta: { coalesceKey: `fn:${first(doc).id}` } });
    doc = ok(r);
    expect(first(doc)).toMatchObject({ body: "print('hi');", imports: ["dart:async"] });
    doc = ok(deleteFunction(doc, first(doc).id));
    expect(functionsOf(doc)).toEqual([]);
  });

  it("refuses duplicates, bad names, names colliding with providers, broken bodies and bad imports", () => {
    let doc = ok(addVariable(createProject("F"), { name: "status", type: "string" }));
    doc = ok(addFunction(doc, { name: "go" }));
    expect(addFunction(doc, { name: "go" })).toMatchObject({ ok: false, error: { code: "duplicate-id" } });
    expect(addFunction(doc, { name: "Bad name" })).toMatchObject({ ok: false });
    expect(addFunction(doc, { name: "statusProvider" })).toMatchObject({ ok: false });
    expect(updateFunction(doc, first(doc).id, { body: "if (x) {" })).toMatchObject({ ok: false, error: { code: "invalid-props" } });
    expect(updateFunction(doc, first(doc).id, { imports: ["https://x.y"] })).toMatchObject({ ok: false });
    expect(updateFunction(doc, "fn_nope", { body: "" })).toMatchObject({ ok: false, error: { code: "not-found" } });
  });

  it("renames the definition and every call: widgets, scaffold and component definitions", () => {
    let doc = ok(addFunction(createProject("F"), { name: "oldName" }));
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: btn("oldName") }));
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: btn("keep") }));
    doc = ok(setScaffoldPart(doc, doc.screens[0].id, "fab", { icon: "add", location: "endFloat", onPressed: { type: "call", name: "oldName" } }));
    doc = { ...doc, components: [{ id: "cmp_1", name: "Card", root: btn("oldName"), exposedProps: [] }] };
    doc = ok(renameFunction(doc, first(doc).id, "newName"));
    expect(first(doc).name).toBe("newName");
    // (the default TODO comment in the body is the author's text and is left alone)
    expect(JSON.stringify({ ...doc, functions: [] })).not.toContain("oldName");
    expect(JSON.stringify(doc)).toContain('"name":"keep"');
    expect(JSON.stringify(doc.screens[0].scaffold)).toContain("newName");
    expect(validateInvariants(doc)).toEqual([]);
    expect(renameFunction(doc, first(doc).id, "keep")).toMatchObject({ ok: true }); // no definition named keep: allowed
  });

  it("refuses renaming onto another definition", () => {
    let doc = ok(addFunction(createProject("F"), { name: "a" }));
    doc = ok(addFunction(doc, { name: "b" }));
    expect(renameFunction(doc, functionsOf(doc)[0].id, "b")).toMatchObject({ ok: false, error: { code: "duplicate-id" } });
  });
});
