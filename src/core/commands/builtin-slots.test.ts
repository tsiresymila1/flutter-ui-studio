import { describe, expect, it } from "vitest";
import { createProject, createWidgetNode, validateInvariants, type ProjectDocument, type WidgetNode } from "@/core/document";
import { generateDart } from "@/core/codegen/generate";
import { addSlotContent, deleteNode, insertNode } from "./index";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const home = (d: ProjectDocument) => generateDart(d).files.find((f) => f.path.endsWith("home_screen.dart"))?.content ?? "";

function withField(type: "TextField" | "ListTile") {
  const node = createWidgetNode(type) as WidgetNode;
  const doc = ok(insertNode(createProject("S"), { parentId: createProject("S").screens[0].root.id, node }));
  return { doc, node };
}
// createProject ids are fresh per call: build everything from one project.
function setup(type: "TextField" | "ListTile") {
  const base = createProject("S");
  const node = createWidgetNode(type) as WidgetNode;
  return { doc: ok(insertNode(base, { parentId: base.screens[0].root.id, node })), node };
}

describe("built-in widget slots", () => {
  it("takes only slot blocks (prefix/suffix, leading/trailing), one widget each", () => {
    const { doc, node } = setup("TextField");
    void withField;
    const text = createWidgetNode("Text") as WidgetNode;
    expect(insertNode(doc, { parentId: node.id, node: text }).ok).toBe(false);
    expect(addSlotContent(doc, node.id, "leading").ok).toBe(false);
    const withSlot = ok(addSlotContent(doc, node.id, "suffix"));
    expect(addSlotContent(withSlot, node.id, "suffix").ok).toBe(false);
    const block = withSlot.screens[0].root.children[0].children[0];
    const filled = ok(insertNode(withSlot, { parentId: block.id, node: createWidgetNode("IconButton") as WidgetNode }));
    expect(insertNode(filled, { parentId: block.id, node: createWidgetNode("Text") as WidgetNode }).ok).toBe(false);
    expect(validateInvariants(filled)).toEqual([]);
  });

  it("exports the slot widget instead of the icon (TextField suffix, ListTile leading)", () => {
    const tf = setup("TextField");
    let doc = ok(addSlotContent(tf.doc, tf.node.id, "suffix"));
    const block = doc.screens[0].root.children[0].children[0];
    doc = ok(insertNode(doc, { parentId: block.id, node: createWidgetNode("IconButton") as WidgetNode }));
    const src = home(doc).replace(/\s+/g, " ");
    expect(src).toMatch(/suffixIcon: IconButton\(/);

    const lt = setup("ListTile");
    let d2 = ok(addSlotContent(lt.doc, lt.node.id, "leading"));
    const b2 = d2.screens[0].root.children[0].children[0];
    d2 = ok(insertNode(d2, { parentId: b2.id, node: createWidgetNode("Switch") as WidgetNode }));
    const s2 = home(d2).replace(/\s+/g, " ");
    expect(s2).toMatch(/leading: Switch\(/);
    expect(s2).not.toContain("leading: Icon(");
    // removing the slot returns to the icon
    d2 = ok(deleteNode(d2, b2.id));
    expect(home(d2).replace(/\s+/g, " ")).toMatch(/leading: Icon\(/);
  });
});
