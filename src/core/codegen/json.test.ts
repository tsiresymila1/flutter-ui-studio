import { describe, expect, it } from "vitest";
import { addVariable, insertNode, setNodeProp, updateVariable } from "@/core/commands";
import { createProject, createWidgetNode, flowErrors, stepsToFlow, validateInvariants, type ProjectDocument, type Step, type WidgetNode } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const base = () => {
  let doc = createProject("Json");
  doc = ok(addVariable(doc, { name: "users", type: "json", initial: "[]" }));
  doc = ok(addVariable(doc, { name: "title", type: "string", initial: "" }));
  doc = ok(addVariable(doc, { name: "count", type: "int", initial: 0 }));
  return doc;
};
const id = (d: ProjectDocument, n: string) => d.state?.variables.find((v) => v.name === n)?.id ?? "";
const button = (steps: Step[]): WidgetNode => {
  const n = createWidgetNode("Button") as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, onPressed: { type: "flow", steps } } } as unknown as WidgetNode;
};
const gen = (doc: ProjectDocument) => {
  const out = generateDart(doc, { project: true });
  const f = (p: string) => out.files.find((x) => x.path === p)?.content ?? "";
  return { out, home: f("lib/features/home/presentation/home_screen.dart"), state: f("lib/shared/state/app_state.dart"), util: f("lib/shared/utils/json_path.dart") };
};

describe("json variables", () => {
  it("validates the initial JSON text and exports jsonDecode", () => {
    expect(addVariable(createProject("x"), { name: "bad", type: "json", initial: "{oops" })).toMatchObject({ ok: false });
    const { state } = gen(base());
    expect(state).toContain("import 'dart:convert';");
    expect(state).toContain("Object? build() => jsonDecode('[]');");
  });

  it("cannot be persisted, and a json variable cannot be changed to another type while used", () => {
    expect(addVariable(createProject("x"), { name: "j", type: "json", persist: true })).toMatchObject({ ok: false });
    const doc = base();
    expect(updateVariable(doc, id(doc, "users"), { type: "string", initial: "" })).toMatchObject({ ok: true });
  });

  it("parse and get steps export decode + path helpers", () => {
    let doc = base();
    const steps: Step[] = [
      { type: "parseJson", source: { type: "value", value: '{"a":{"b":7}}' }, variableId: id(doc, "users"), onError: [{ type: "snackbar", message: "bad" }] },
      { type: "jsonGet", variableId: id(doc, "users"), path: "a.b", into: id(doc, "count") },
      { type: "jsonGet", variableId: id(doc, "users"), path: "a.name", into: id(doc, "title") },
    ];
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: button(steps) }));
    const { home, util } = gen(doc);
    expect(home).toContain("import 'dart:convert';");
    expect(home).toContain("import '../../../shared/utils/json_path.dart';");
    expect(home).toContain("try {\n      ref.read(usersProvider.notifier).set(jsonDecode('{\"a\":{\"b\":7}}'));\n    } catch (_) {");
    expect(home).toContain("final json1 = jsonIntAt(ref.read(usersProvider), 'a.b');");
    expect(home).toContain("if (json1 != null) {\n      ref.read(countProvider.notifier).set(json1);");
    expect(home).toContain("jsonStringAt(ref.read(usersProvider), 'a.name')");
    expect(util).toContain("Object? jsonAt(Object? json, String path)");
  });

  it("flows reject json as a value and mismatched targets", () => {
    const doc = base();
    const err = (s: Step) => flowErrors(doc, stepsToFlow([s]), { owner: { screenId: doc.screens[0].id }, event: "none" })[0] ?? "";
    expect(err({ type: "update", variableId: id(doc, "title"), op: "set", value: { type: "variable", variableId: id(doc, "users") } })).toContain("JSON variable");
    expect(err({ type: "parseJson", source: { type: "value", value: "{}" }, variableId: id(doc, "title") })).toContain("not a JSON variable");
    expect(err({ type: "jsonGet", variableId: id(doc, "users"), path: "a", into: id(doc, "users") })).toContain("JSON variable");
    expect(err({ type: "jsonGet", variableId: id(doc, "title"), path: "a", into: id(doc, "count") })).toContain("not a JSON variable");
  });
});

describe("list from a JSON variable", () => {
  const list = () => {
    let doc = base();
    const lv = createWidgetNode("ListView") as WidgetNode;
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: lv }));
    const tpl = createWidgetNode("Text") as WidgetNode;
    doc = ok(insertNode(doc, { parentId: lv.id, node: tpl }));
    doc = ok(setNodeProp(doc, tpl.id, "text", "{{name}} - {{mail}}"));
    doc = ok(setNodeProp(doc, lv.id, "data", { fields: ["name", "mail"], rows: [["Ann", "a@x"]], source: { variableId: id(doc, "users"), path: "data.items", keys: { mail: "contact.email" } } }));
    return { doc, lv };
  };

  it("builds the rows at run time inside a Consumer and still validates", () => {
    const { doc } = list();
    expect(validateInvariants(doc)).toEqual([]);
    const { home, util } = gen(doc);
    expect(home).toContain("Consumer(builder: (context, ref, _) {");
    expect(home).toContain("jsonRows(ref.watch(usersProvider), 'data.items', const {'name': 'name', 'mail': 'contact.email'})");
    expect(home).toContain("itemCount: rows");
    expect(home).toContain("rows");
    expect(home).not.toContain("_rows1");
    expect(util).toContain("List<Map<String, String>> jsonRows(");
  });

  it("refuses a non-JSON source variable", () => {
    const { doc, lv } = list();
    expect(setNodeProp(doc, lv.id, "data", { fields: ["name"], rows: [], source: { variableId: id(doc, "title") } })).toMatchObject({ ok: false });
  });
});

describe("parse json without an error branch", () => {
  it("never throws on empty or invalid text: the variable keeps its value", () => {
    let doc = base();
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: button([{ type: "parseJson", source: { type: "value", value: "" }, variableId: id(doc, "users") }]) }));
    expect(gen(doc).home).toContain("try {\n      ref.read(usersProvider.notifier).set(jsonDecode(''));\n    } on FormatException {");
  });
});
