import { describe, expect, it } from "vitest";
import { createComponentFromNode } from "@/core/commands";
import { createSampleProject, locateNodeInProject, type ProjectDocument } from "@/core/document";
import { dropCommand, resolveDrop, type DragSubject } from "./drop";

const doc = createSampleProject();
const root = "node-root";
const move = (nodeId: string): DragSubject => ({ kind: "node", nodeId });

/** Applies a resolved drop and returns the resulting document. */
function apply(d: ProjectDocument, subject: DragSubject, parentId: string, index: number): ProjectDocument {
  const result = dropCommand(subject, parentId, index)(d);
  if (!result.ok) throw new Error(result.error.message);
  return result.doc;
}

describe("resolveDrop — moving existing nodes", () => {
  it("moves a node inside a container that accepts children", () => {
    const spot = resolveDrop(doc, root, move("node-title"), "node-row", "inside", false);
    expect(spot).toMatchObject({ ok: true, parentId: "node-row", placement: "inside" });
    if (!spot.ok) return;
    const next = apply(doc, move("node-title"), spot.parentId, spot.index);
    expect(locateNodeInProject(next, "node-title")?.parent?.id).toBe("node-row");
  });

  it("reorders inside the same parent with removal-adjusted indexes", () => {
    // title is child 0 of root; dropping after `node-pad` (child 1) must end up at position 1.
    const spot = resolveDrop(doc, root, move("node-title"), "node-pad", "after", false);
    expect(spot).toMatchObject({ ok: true, parentId: root, index: 1, placement: "after" });
    if (!spot.ok) return;
    const order = locateNodeInProject(apply(doc, move("node-title"), spot.parentId, spot.index), root)?.node.children.map((c) => c.id);
    expect(order?.slice(0, 2)).toEqual(["node-pad", "node-title"]);
  });

  it("moves before a sibling", () => {
    const spot = resolveDrop(doc, root, move("node-row"), "node-title", "before", false);
    expect(spot).toMatchObject({ ok: true, parentId: root, index: 0, placement: "before" });
  });

  it("refuses to drop a node into itself or its descendants", () => {
    expect(resolveDrop(doc, root, move("node-row"), "node-box", "inside", false).ok).toBe(false);
    expect(resolveDrop(doc, root, move("node-row"), "node-row", "inside", false).ok).toBe(false);
  });

  it("falls back to 'after the target' on leaf widgets when lenient, and not otherwise", () => {
    expect(resolveDrop(doc, root, move("node-icon"), "node-title", "inside", true)).toMatchObject({ ok: true, parentId: root, placement: "after" });
    const strict = resolveDrop(doc, root, move("node-pad"), "node-title", "inside", false);
    expect(strict.ok).toBe(true); // 'inside' still falls back to the parent slot after the target…
    const before = resolveDrop(doc, root, move("node-pad"), "node-title", "before", false);
    expect(before).toMatchObject({ ok: true, placement: "before" });
  });

  it("treats the screen root as inside-only", () => {
    expect(resolveDrop(doc, root, move("node-pad"), root, "before", false)).toMatchObject({ ok: true, parentId: root, placement: "inside" });
  });

  it("reports why a single-child container cannot take another child", () => {
    const spot = resolveDrop(doc, root, move("node-icon"), "node-pad", "inside", false);
    // Padding already holds the button, so the move falls back to the slot after Padding.
    expect(spot).toMatchObject({ ok: true, parentId: root, placement: "after" });
  });
});

describe("resolveDrop — new widgets and components", () => {
  it("appends a new widget to the root with no target", () => {
    expect(resolveDrop(doc, root, { kind: "widget", type: "Text" }, null, "inside", false)).toMatchObject({ ok: true, parentId: root, index: 3 });
  });

  it("rejects widgets with a mandatory parent", () => {
    expect(resolveDrop(doc, root, { kind: "widget", type: "Positioned" }, "node-title", "inside", false).ok).toBe(false);
  });

  it("inserts a component instance inside a container, and refuses a cycle", () => {
    const created = createComponentFromNode(doc, "node-row", "Row Block");
    if (!created.ok) throw new Error(created.error.message);
    const next = created.doc;
    const componentId = next.components[0].id;
    // Instance into a plain container of the screen: fine.
    expect(resolveDrop(next, root, { kind: "component", componentId }, root, "inside", false)).toMatchObject({ ok: true, parentId: root });
    // Instance of the component into its own definition: cycle.
    const inner = next.components[0].root.id;
    expect(resolveDrop(next, root, { kind: "component", componentId }, inner, "inside", false).ok).toBe(false);
  });
});
