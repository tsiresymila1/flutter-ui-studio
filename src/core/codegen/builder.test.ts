import { describe, expect, it } from "vitest";
import { addVariable, insertNode, setNodeProp } from "@/core/commands";
import { createProject, createWidgetNode, type ProjectDocument, type WidgetNode } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const node = (type: "ListView" | "GridView"): WidgetNode => createWidgetNode(type) as WidgetNode;
const screen = (doc: ProjectDocument) => generateDart(doc, { project: true }).files.find((f) => f.path.includes("/presentation/"))?.content ?? "";

function withRows(type: "ListView" | "GridView", fromJson: boolean): ProjectDocument {
  let doc = createProject("Builder");
  if (fromJson) doc = ok(addVariable(doc, { name: "todos", type: "json", initial: "[]" }));
  const list = node(type);
  doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: list }));
  const item = createWidgetNode("Text") as WidgetNode;
  doc = ok(insertNode(doc, { parentId: list.id, node: { ...item, props: { ...(item as { props: object }).props, text: "{{title}}" } } as WidgetNode }));
  doc = ok(setNodeProp(doc, list.id, "data", {
    fields: ["title"],
    rows: [["Alpha"], ["Beta"]],
    ...(fromJson ? { source: { variableId: doc.state?.variables[0].id ?? "", keys: { title: "name" } } } : {}),
  }));
  return doc;
}

describe("list and grid builders", () => {
  it("exports a ListView.builder with sample rows and the item template", () => {
    const code = screen(withRows("ListView", false));
    expect(code).toContain("ListView.builder(");
    expect(code).toContain("itemCount: _rows1.length");
    expect(code).toContain("itemBuilder: (context, index) => Text('${_rows1[index]['title']}')");
    expect(generateDart(withRows("ListView", false), { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("exports a GridView.builder driven by a JSON variable", () => {
    const doc = withRows("GridView", true);
    const code = screen(doc);
    expect(code).toContain("GridView.builder(");
    expect(code).toContain("itemCount: rows1.length");
    expect(code).toContain("jsonRows(ref.watch(todosProvider)");
    expect(code).toContain("'title': 'name'");
    expect(code).toContain("Consumer(builder: (context, ref, _)");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("keeps a plain ListView when no builder data is set", () => {
    let doc = createProject("Plain");
    const list = node("ListView");
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: list }));
    expect(screen(doc)).toContain("ListView(");
    expect(screen(doc)).not.toContain("ListView.builder");
  });
});
