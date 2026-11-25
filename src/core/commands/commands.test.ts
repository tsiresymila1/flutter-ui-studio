import { describe, expect, it } from "vitest";
import {
  createSampleProject,
  createWidgetNode,
  collectNodeIds,
  locateNodeInProject,
  parseProject,
  type ProjectDocument,
} from "@/core/document";
import {
  addScreen,
  canRedo,
  canUndo,
  createHistory,
  deleteNode,
  deleteScreen,
  duplicateNode,
  insertNode,
  moveNode,
  moveNodeBy,
  pushHistory,
  redo,
  resetScreen,
  setNodeProp,
  undo,
  updateNodeEditor,
  type CommandResult,
} from "./index";

const ok = (r: CommandResult): ProjectDocument => {
  if (!r.ok) throw new Error(`expected ok, got ${r.error.code}: ${r.error.message}`);
  return r.doc;
};
const code = (r: CommandResult) => (r.ok ? "ok" : r.error.code);
const assertValid = (doc: ProjectDocument) => {
  const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
  expect(parsed.ok, JSON.stringify(parsed.ok ? [] : parsed.errors)).toBe(true);
};

describe("insertNode", () => {
  it("inserts at an index, selects the node, and does not mutate the input", () => {
    const doc = createSampleProject();
    const snapshot = JSON.stringify(doc);
    const node = createWidgetNode("Text");
    const res = insertNode(doc, { parentId: "node-root", node, index: 1 });
    const next = ok(res);
    expect(JSON.stringify(doc)).toBe(snapshot);
    expect(next.screens[0].root.children[1].id).toBe(node.id);
    expect(res.ok && res.meta.selectNodeId).toBe(node.id);
    assertValid(next);
  });

  it("rejects invalid parents: leaf, full single-child, unknown parent", () => {
    const doc = createSampleProject();
    expect(code(insertNode(doc, { parentId: "node-title", node: createWidgetNode("Text") }))).toBe("invalid-placement");
    expect(code(insertNode(doc, { parentId: "node-pad", node: createWidgetNode("Text") }))).toBe("invalid-placement");
    expect(code(insertNode(doc, { parentId: "nope", node: createWidgetNode("Text") }))).toBe("not-found");
  });

  it("rejects duplicate IDs and invalid props", () => {
    const doc = createSampleProject();
    const dup = { ...createWidgetNode("Text"), id: "node-title" };
    expect(code(insertNode(doc, { parentId: "node-root", node: dup }))).toBe("duplicate-id");
    const bad = createWidgetNode("Icon");
    (bad.props as { icon: string }).icon = "nonexistent";
    expect(code(insertNode(doc, { parentId: "node-root", node: bad }))).toBe("invalid-props");
  });
});

describe("setNodeProp", () => {
  it("sets nested props and clears them (pruning empty objects)", () => {
    let doc = createSampleProject();
    doc = ok(setNodeProp(doc, "node-box-text", "style.fontSize", 20));
    expect((locateNodeInProject(doc, "node-box-text")?.node as { props: { style?: { fontSize: number } } }).props.style?.fontSize).toBe(20);
    doc = ok(setNodeProp(doc, "node-box-text", "style.fontSize", undefined));
    expect((locateNodeInProject(doc, "node-box-text")?.node as { props: Record<string, unknown> }).props).toEqual({ text: "Card" });
    assertValid(doc);
  });

  it("rejects invalid values without changing the document", () => {
    const doc = createSampleProject();
    const res = setNodeProp(doc, "node-pad", "padding.top", -1);
    expect(code(res)).toBe("invalid-props");
    expect(code(setNodeProp(doc, "node-title", "style.color", { tokenId: "ghost" }))).toBe("invalid-reference");
    expect(code(setNodeProp(doc, "ghost", "text", "x"))).toBe("not-found");
  });

  it("coalesces rapid edits of the same prop", () => {
    const doc = createSampleProject();
    const r = setNodeProp(doc, "node-box-text", "text", "A");
    expect(r.ok && r.meta.coalesceKey).toBe("prop:node-box-text:text");
  });
});

describe("deleteNode / duplicateNode", () => {
  it("deletes a subtree and selects the parent; root is protected", () => {
    const doc = createSampleProject();
    const res = deleteNode(doc, "node-row");
    expect(locateNodeInProject(ok(res), "node-icon")).toBeNull();
    expect(res.ok && res.meta.selectNodeId).toBe("node-root");
    expect(code(deleteNode(doc, "node-root"))).toBe("root-protected");
  });

  it("duplicates with fresh IDs recursively, right after the original", () => {
    const doc = createSampleProject();
    const res = duplicateNode(doc, "node-row");
    const next = ok(res);
    const children = next.screens[0].root.children;
    expect(children).toHaveLength(4);
    const ids = collectNodeIds(next.screens[0].root);
    expect(new Set(ids).size).toBe(ids.length);
    expect(res.ok && res.meta.selectNodeId).toBe(children[3].id);
    expect(children[3].children.map((c) => c.type)).toEqual(["Icon", "Container"]);
    assertValid(next);
  });

  it("refuses to duplicate into a full single-child parent", () => {
    expect(code(duplicateNode(createSampleProject(), "node-btn"))).toBe("invalid-placement");
  });
});

describe("moveNode", () => {
  it("reorders siblings and moves between parents", () => {
    let doc = createSampleProject();
    doc = ok(moveNode(doc, { nodeId: "node-title", newParentId: "node-root", index: 2 }));
    expect(doc.screens[0].root.children.map((c) => c.id)).toEqual(["node-pad", "node-row", "node-title"]);
    doc = ok(moveNode(doc, { nodeId: "node-icon", newParentId: "node-root", index: 0 }));
    expect(doc.screens[0].root.children[0].id).toBe("node-icon");
    assertValid(doc);
  });

  it("prevents cycles, root moves, and invalid parents", () => {
    const doc = createSampleProject();
    expect(code(moveNode(doc, { nodeId: "node-row", newParentId: "node-box", index: 0 }))).toBe("cycle");
    expect(code(moveNode(doc, { nodeId: "node-row", newParentId: "node-row", index: 0 }))).toBe("cycle");
    expect(code(moveNode(doc, { nodeId: "node-root", newParentId: "node-row", index: 0 }))).toBe("root-protected");
    expect(code(moveNode(doc, { nodeId: "node-title", newParentId: "node-btn", index: 0 }))).toBe("invalid-placement");
    expect(code(moveNode(doc, { nodeId: "node-title", newParentId: "node-pad", index: 0 }))).toBe("invalid-placement");
  });

  it("allows reordering the only child of a single-child parent", () => {
    const doc = createSampleProject();
    expect(code(moveNode(doc, { nodeId: "node-btn", newParentId: "node-pad", index: 0 }))).toBe("ok");
  });

  it("moveNodeBy stops at the edges", () => {
    const doc = createSampleProject();
    expect(code(moveNodeBy(doc, "node-title", -1))).toBe("invalid-placement");
    expect(ok(moveNodeBy(doc, "node-title", 1)).screens[0].root.children[1].id).toBe("node-title");
  });
});

describe("editor metadata and screens", () => {
  it("stores and clears editor metadata", () => {
    let doc = ok(updateNodeEditor(createSampleProject(), "node-title", { name: "Heading", locked: true }));
    expect(locateNodeInProject(doc, "node-title")?.node.editor).toEqual({ name: "Heading", locked: true });
    doc = ok(updateNodeEditor(doc, "node-title", { name: "", locked: false }));
    expect(locateNodeInProject(doc, "node-title")?.node.editor).toBeUndefined();
  });

  it("adds, deletes screens and resets a root", () => {
    let doc = createSampleProject();
    const added = addScreen(doc);
    doc = ok(added);
    expect(doc.screens).toHaveLength(2);
    expect(added.ok && added.meta.activeScreenId).toBe(doc.screens[1].id);
    expect(code(deleteScreen(createSampleProject(), "scr_home"))).toBe("last-screen");
    doc = ok(deleteScreen(doc, doc.screens[1].id));
    doc = ok(resetScreen(doc, "scr_home"));
    expect(doc.screens[0].root.children).toHaveLength(0);
    assertValid(doc);
  });
});

describe("history", () => {
  it("undoes and redoes, clearing redo on a new edit", () => {
    const d0 = createSampleProject();
    const d1 = ok(setNodeProp(d0, "node-title", "text", "A"));
    const d2 = ok(setNodeProp(d1, "node-title", "text", "B"));
    let h = createHistory(d0);
    h = pushHistory(h, d1, { label: "one", now: 0 });
    h = pushHistory(h, d2, { label: "two", now: 5000 });
    expect(canUndo(h) && !canRedo(h)).toBe(true);
    h = undo(h);
    expect(h.present).toBe(d1);
    expect(canRedo(h)).toBe(true);
    h = redo(h);
    expect(h.present).toBe(d2);
    h = undo(undo(h));
    expect(h.present).toBe(d0);
    h = pushHistory(h, d1, { label: "branch", now: 9000 });
    expect(canRedo(h)).toBe(false);
  });

  it("coalesces within the window only for the same key", () => {
    const d0 = createSampleProject();
    const d1 = ok(setNodeProp(d0, "node-title", "text", "A"));
    const d2 = ok(setNodeProp(d1, "node-title", "text", "AB"));
    const d3 = ok(setNodeProp(d2, "node-title", "text", "ABC"));
    let h = createHistory(d0);
    h = pushHistory(h, d1, { label: "e", coalesceKey: "k", now: 0 });
    h = pushHistory(h, d2, { label: "e", coalesceKey: "k", now: 300 });
    expect(h.past).toHaveLength(1);
    h = pushHistory(h, d3, { label: "e", coalesceKey: "k", now: 5000 });
    expect(h.past).toHaveLength(2);
    expect(undo(undo(h)).present).toBe(d0);
  });

  it("every undo/redo state stays a valid document", () => {
    let doc = createSampleProject();
    let h = createHistory(doc);
    const steps = [
      (d: ProjectDocument) => insertNode(d, { parentId: "node-root", node: createWidgetNode("Row") }),
      (d: ProjectDocument) => duplicateNode(d, "node-row"),
      (d: ProjectDocument) => deleteNode(d, "node-title"),
      (d: ProjectDocument) => moveNodeBy(d, "node-row", 1),
    ];
    steps.forEach((step, i) => {
      doc = ok(step(doc));
      h = pushHistory(h, doc, { label: `s${i}`, now: i * 5000 });
    });
    while (canUndo(h)) {
      h = undo(h);
      assertValid(h.present);
    }
    while (canRedo(h)) {
      h = redo(h);
      assertValid(h.present);
    }
    expect(h.present).toBe(doc);
  });
});
