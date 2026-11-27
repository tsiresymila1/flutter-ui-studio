import { describe, expect, it } from "vitest";
import {
  createProject,
  customWidgetsOf,
  parseProject,
  validateInvariants,
  type CustomWidgetProp,
  type ProjectDocument,
  type WidgetNode,
} from "@/core/document";
import { generateDart } from "@/core/codegen/generate";
import { addCustomWidget, createCustomWidgetNode, deleteCustomWidget, insertNode, deleteNode, renameCustomWidget, setCustomWidgetValue, updateCustomWidget, addSlotContent, createComponentFromNode } from "./index";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const PROPS: CustomWidgetProp[] = [
  { key: "title", type: "string", default: "Hello" },
  { key: "count", type: "int" },
  { key: "tint", type: "color", default: "#2196F3" },
  { key: "content", type: "widget" },
];
const withWidget = () => ok(addCustomWidget(createProject("W"), { name: "Badge2", props: PROPS }));
const place = (doc: ProjectDocument) => {
  const def = customWidgetsOf(doc)[0];
  const node = createCustomWidgetNode(def);
  return { doc: ok(insertNode(doc, { parentId: doc.screens[0].root.id, node })), node };
};
const file = (doc: ProjectDocument, path: string) => generateDart(doc).files.find((f) => f.path === path)?.content ?? "";

describe("custom widget definitions", () => {
  it("adds, edits (coalesced), renames and deletes a definition", () => {
    let doc = withWidget();
    const id = customWidgetsOf(doc)[0].id;
    expect(customWidgetsOf(doc)[0]).toMatchObject({ name: "Badge2", body: "return const Placeholder();\n" });
    const r = updateCustomWidget(doc, id, { body: "return Text(title);", imports: ["package:intl/intl.dart"], doc: "A badge." });
    expect(r).toMatchObject({ ok: true, meta: { coalesceKey: `cw:${id}` } });
    doc = ok(r);
    expect(customWidgetsOf(doc)[0]).toMatchObject({ body: "return Text(title);", imports: ["package:intl/intl.dart"], doc: "A badge." });
    doc = ok(renameCustomWidget(doc, id, "Pill"));
    expect(customWidgetsOf(doc)[0].name).toBe("Pill");
    doc = ok(deleteCustomWidget(doc, id));
    expect(doc.customWidgets).toBeUndefined();
  });

  it("refuses bad names, reserved props, bad defaults, duplicates and broken bodies", () => {
    const base = createProject("W");
    for (const name of ["lower", "Has Space", "Card", "Text", "1Bad"]) expect(addCustomWidget(base, { name }).ok).toBe(false);
    for (const props of [
      [{ key: "key", type: "string" }],
      [{ key: "class", type: "string" }],
      [{ key: "a", type: "int", default: 1.5 }],
      [{ key: "a", type: "color", default: "red" }],
      [{ key: "a", type: "widget", default: "x" }],
      [{ key: "a", type: "bool" }, { key: "a", type: "int" }],
    ] as CustomWidgetProp[][]) expect(addCustomWidget(base, { name: "Ok", props }).ok).toBe(false);
    expect(addCustomWidget(base, { name: "Ok", body: "return (;" }).ok).toBe(false);
    const doc = withWidget();
    expect(addCustomWidget(doc, { name: "badge2" }).ok).toBe(false);
    const placed = place(doc);
    const comp = ok(createComponentFromNode(placed.doc, placed.node.id, "Panel"));
    expect(addCustomWidget(comp, { name: "Panel" }).ok).toBe(false);
  });

  it("round-trips through parse and flags an unknown definition on an instance", () => {
    const { doc } = place(withWidget());
    expect(parseProject(JSON.parse(JSON.stringify(doc))).ok).toBe(true);
    const broken = JSON.parse(JSON.stringify({ ...doc, customWidgets: [] }));
    expect(validateInvariants(broken).some((i) => /unknown custom widget/.test(i.message))).toBe(true);
  });
});

describe("custom widget instances", () => {
  it("starts with a slot block per widget prop, sets and clears values, refuses bad ones", () => {
    const placed = place(withWidget());
    const node = placed.node;
    let doc = placed.doc;
    expect(node.children.map((c) => (c as { props: { slot: string } }).props.slot)).toEqual(["content"]);
    doc = ok(setCustomWidgetValue(doc, node.id, "title", "Hi"));
    doc = ok(setCustomWidgetValue(doc, node.id, "count", 3));
    expect(setCustomWidgetValue(doc, node.id, "count", 1.5).ok).toBe(false);
    expect(setCustomWidgetValue(doc, node.id, "tint", "blue").ok).toBe(false);
    expect(setCustomWidgetValue(doc, node.id, "content", "x").ok).toBe(false);
    expect(setCustomWidgetValue(doc, node.id, "nope", 1).ok).toBe(false);
    doc = ok(setCustomWidgetValue(doc, node.id, "title", undefined));
    const inst = doc.screens[0].root.children[0] as Extract<WidgetNode, { type: "CustomWidget" }>;
    expect(inst.props.values).toEqual({ count: 3 });
    expect(validateInvariants(doc)).toEqual([]);
  });

  it("takes only slot blocks as children, one widget per slot", () => {
    const { doc, node } = place(withWidget());
    const text = { id: "t1", type: "Text", props: { text: "x" }, children: [] } as unknown as WidgetNode;
    expect(insertNode(doc, { parentId: node.id, node: text }).ok).toBe(false);
    const slotId = node.children[0].id;
    const one = ok(insertNode(doc, { parentId: slotId, node: text }));
    const second = { ...text, id: "t2" } as WidgetNode;
    expect(insertNode(one, { parentId: slotId, node: second }).ok).toBe(false);
    expect(validateInvariants(one)).toEqual([]);
    expect(addSlotContent(doc, node.id, "content").ok).toBe(false); // already has its block
    expect(addSlotContent(doc, node.id, "title").ok).toBe(false); // not a widget prop
  });

  it("blocks deleting a used definition; removing the instance frees it", () => {
    const placed = place(withWidget());
    const node = placed.node;
    let doc = placed.doc;
    const id = customWidgetsOf(doc)[0].id;
    const r = deleteCustomWidget(doc, id);
    expect(r.ok).toBe(false);
    doc = ok(deleteNode(doc, node.id));
    expect(deleteCustomWidget(doc, id).ok).toBe(true);
  });

  it("keeps instances valid when props change: drops stale values and slots, adds new slots", () => {
    const placed = place(withWidget());
    const node = placed.node;
    let doc = placed.doc;
    const id = customWidgetsOf(doc)[0].id;
    doc = ok(setCustomWidgetValue(doc, node.id, "count", 3));
    doc = ok(updateCustomWidget(doc, id, { props: [{ key: "count", type: "string" }, { key: "extra", type: "widget" }] }));
    const inst = doc.screens[0].root.children[0] as Extract<WidgetNode, { type: "CustomWidget" }>;
    expect(inst.props.values).toEqual({});
    expect(inst.children.map((c) => (c as { props: { slot: string } }).props.slot)).toEqual(["extra"]);
    expect(validateInvariants(doc)).toEqual([]);
  });
});

describe("custom widget export", () => {
  it("writes the class file, uses it from the screen, and adds imported packages", () => {
    const placed = place(withWidget());
    const node = placed.node;
    let doc = placed.doc;
    const id = customWidgetsOf(doc)[0].id;
    doc = ok(updateCustomWidget(doc, id, { body: "return Column(children: [Text(title), content]);", imports: ["package:intl/intl.dart"], doc: "A badge." }));
    doc = ok(setCustomWidgetValue(doc, node.id, "title", "Yo"));
    doc = ok(insertNode(doc, { parentId: node.children[0].id, node: { id: "t1", type: "Text", props: { text: "inner" }, children: [] } as unknown as WidgetNode }));

    const widget = file(doc, "lib/shared/widgets/custom/badge2.dart");
    expect(widget).toContain("import 'package:intl/intl.dart';");
    expect(widget).toContain("/// A badge.");
    expect(widget).toContain("class Badge2 extends StatelessWidget {");
    expect(widget).toContain("this.title = 'Hello',");
    expect(widget).toContain("this.count = 0,");
    expect(widget).toContain("this.tint = const Color(0xFF2196F3),");
    expect(widget).toContain("this.content = const SizedBox.shrink(),");
    expect(widget).toContain("final String title;");
    expect(widget).toContain("final Widget content;");
    expect(widget).toContain("Widget build(BuildContext context) {\n    return Column(children: [Text(title), content]);\n  }");

    const home = generateDart(doc).files.find((f) => f.path.endsWith("home_screen.dart"))?.content ?? "";
    expect(home).toContain("import '../../../shared/widgets/custom/badge2.dart';");
    expect(home.replace(/\s+/g, " ")).toContain("Badge2(title: 'Yo', content: Text('inner'");
    const pub = generateDart(doc, { project: true }).files.find((f) => f.path === "pubspec.yaml")?.content ?? "";
    expect(pub).toContain("  intl: any\n");
    expect(generateDart(doc).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});
