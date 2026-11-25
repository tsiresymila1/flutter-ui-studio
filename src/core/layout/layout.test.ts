import { describe, expect, it } from "vitest";
import { insertNode } from "@/core/commands";
import { createProject, createSampleProject, createWidgetNode, type ProjectDocument } from "@/core/document";
import { SCREEN_CONSTRAINTS, childConstraints, measureFill } from "./constraints";
import { validateLayout } from "./validate";

function build(...steps: ((d: ProjectDocument) => ReturnType<typeof insertNode>)[]): ProjectDocument {
  let doc = createProject("L");
  for (const s of steps) {
    const r = s(doc);
    if (!r.ok) throw new Error(r.error.message);
    doc = r.doc;
  }
  return doc;
}

describe("constraints", () => {
  it("gives Column children an unbounded height but a bounded width", () => {
    const col = createWidgetNode("Column");
    const child = createWidgetNode("Row");
    expect(childConstraints(col, child, SCREEN_CONSTRAINTS)).toEqual({ boundedW: true, boundedH: false });
  });

  it("gives Expanded children the bounded main axis", () => {
    const col = createWidgetNode("Column");
    expect(childConstraints(col, createWidgetNode("Expanded"), SCREEN_CONSTRAINTS)).toMatchObject({ boundedH: true });
  });

  it("fills only when bounded", () => {
    const row = createWidgetNode("Row");
    expect(measureFill(row, { boundedW: true, boundedH: true })).toMatchObject({ w: true });
    expect(measureFill(row, { boundedW: false, boundedH: true })).toMatchObject({ w: false });
  });

  it("forces boxes (not text) to fill under tight constraints", () => {
    const box = createWidgetNode("Container"); // fixed 100x100
    expect(measureFill(box, { boundedW: true, boundedH: true })).toEqual({ w: false, h: false });
    expect(measureFill(box, { boundedW: true, boundedH: true, tightH: true })).toEqual({ w: false, h: true });
    expect(measureFill(createWidgetNode("Text"), { boundedW: true, boundedH: true, tightH: true }).h).toBe(false);
  });
});

describe("validateLayout", () => {
  it("is clean for the sample project", () => {
    expect(validateLayout(createSampleProject())).toEqual([]);
  });

  it("flags Expanded inside a Column that has an unbounded height", () => {
    const inner = createWidgetNode("Column");
    const expanded = createWidgetNode("Expanded");
    const doc = build(
      (d) => insertNode(d, { parentId: d.screens[0].root.id, node: createWidgetNode("Column") }),
      (d) => insertNode(d, { parentId: d.screens[0].root.id, node: inner }),
      (d) => insertNode(d, { parentId: inner.id, node: expanded }),
    );
    const diags = validateLayout(doc);
    expect(diags.some((d) => d.code === "layout/unbounded-flex" && d.nodeId === expanded.id && d.severity === "error")).toBe(true);
  });

  it("accepts Expanded directly in a bounded Column and when the nested Column is itself Expanded", () => {
    const ex1 = createWidgetNode("Expanded");
    const doc = build((d) => insertNode(d, { parentId: d.screens[0].root.id, node: ex1 }));
    expect(validateLayout(doc)).toEqual([]);

    const outerEx = createWidgetNode("Expanded");
    const inner = createWidgetNode("Column");
    const ex2 = createWidgetNode("Expanded");
    const doc2 = build(
      (d) => insertNode(d, { parentId: d.screens[0].root.id, node: outerEx }),
      (d) => insertNode(d, { parentId: outerEx.id, node: inner }),
      (d) => insertNode(d, { parentId: inner.id, node: ex2 }),
    );
    expect(validateLayout(doc2)).toEqual([]);
  });

  it("flags crossAxis stretch with unbounded width (Column in a Row)", () => {
    const row = createWidgetNode("Row");
    const col = createWidgetNode("Column");
    col.props.crossAxisAlignment = "stretch";
    const doc = build(
      (d) => insertNode(d, { parentId: d.screens[0].root.id, node: row }),
      (d) => insertNode(d, { parentId: row.id, node: col }),
    );
    expect(validateLayout(doc).some((d) => d.code === "layout/unbounded-stretch" && d.nodeId === col.id)).toBe(true);
  });

  it("warns when fixed-size children overflow a Row", () => {
    const row = createWidgetNode("Row");
    const mk = () => {
      const c = createWidgetNode("Container");
      c.props.width = 250;
      return c;
    };
    const doc = build(
      (d) => insertNode(d, { parentId: d.screens[0].root.id, node: row }),
      (d) => insertNode(d, { parentId: row.id, node: mk() }),
      (d) => insertNode(d, { parentId: row.id, node: mk() }),
    );
    expect(validateLayout(doc).some((d) => d.code === "layout/overflow" && d.nodeId === row.id)).toBe(true);
  });
});
