import { describe, expect, it } from "vitest";
import { insertNode } from "@/core/commands";
import { createProject, createSampleProject, createWidgetNode, type ProjectDocument, type WidgetNode } from "@/core/document";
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

  it("hands `stretch` children a tight cross axis", () => {
    const stretch = (type: "Column" | "Row") => {
      const n = createWidgetNode(type);
      n.props.crossAxisAlignment = "stretch";
      return n;
    };
    const box = createWidgetNode("Container");
    expect(childConstraints(stretch("Column"), box, SCREEN_CONSTRAINTS)).toMatchObject({ tightW: true });
    expect(childConstraints(stretch("Row"), box, SCREEN_CONSTRAINTS)).toMatchObject({ tightH: true });
    expect(childConstraints(createWidgetNode("Column"), box, SCREEN_CONSTRAINTS).tightW).toBeUndefined();
    // A Container without a size fills the stretched axis; with `start` it wraps its content.
    expect(measureFill(box, childConstraints(stretch("Column"), box, SCREEN_CONSTRAINTS)).w).toBe(true);
    expect(measureFill(box, childConstraints(createWidgetNode("Column"), box, SCREEN_CONSTRAINTS)).w).toBe(false);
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

describe("scroll views, text fields and components", () => {
  const node = <T extends WidgetNode>(n: T): T => n;
  const withChildren = (children: WidgetNode[]): ProjectDocument => {
    const doc = createSampleProject();
    doc.screens[0].root.children = children;
    return doc;
  };
  const list = (id: string, props: Partial<{ shrinkWrap: boolean; scrollDirection: "vertical" | "horizontal" }> = {}): WidgetNode =>
    node({ id, type: "ListView", props: { scrollDirection: "vertical", shrinkWrap: false, itemSpacing: 0, ...props }, children: [] });

  it("flags a ListView inside a Column (unbounded height) unless it shrink-wraps or is Expanded", () => {
    const bad = validateLayout(withChildren([list("l1")]));
    expect(bad.some((d) => d.code === "layout/unbounded-scroll" && d.nodeId === "l1")).toBe(true);

    expect(validateLayout(withChildren([list("l2", { shrinkWrap: true })])).some((d) => d.code === "layout/unbounded-scroll")).toBe(false);
    const expanded = node({ id: "e", type: "Expanded", props: { flex: 1 }, children: [list("l3")] });
    expect(validateLayout(withChildren([expanded])).some((d) => d.code === "layout/unbounded-scroll")).toBe(false);
  });

  it("flags a horizontal ListView inside a Row", () => {
    const row = node({
      id: "r",
      type: "Row",
      props: { mainAxisAlignment: "start", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 0 },
      children: [list("lh", { scrollDirection: "horizontal" })],
    });
    expect(validateLayout(withChildren([row])).some((d) => d.code === "layout/unbounded-scroll" && d.nodeId === "lh")).toBe(true);
  });

  it("flags a TextField inside a Row but not in a Column", () => {
    const field = (id: string): WidgetNode =>
      node({ id, type: "TextField", props: { border: "outline", filled: false, obscureText: false, enabled: true }, children: [] });
    const row = node({
      id: "r2",
      type: "Row",
      props: { mainAxisAlignment: "start", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 0 },
      children: [field("tf-row")],
    });
    const diagnostics = validateLayout(withChildren([row, field("tf-col")]));
    expect(diagnostics.some((d) => d.code === "layout/unbounded-textfield" && d.nodeId === "tf-row")).toBe(true);
    expect(diagnostics.some((d) => d.nodeId === "tf-col")).toBe(false);
  });

  it("gives scroll view items a tight cross axis and an unbounded main axis", () => {
    const parent = list("lp");
    const child = createWidgetNode("Container");
    expect(childConstraints(parent, child, SCREEN_CONSTRAINTS)).toEqual({ boundedW: true, boundedH: false, tightW: true });
  });

  it("lets a Button with infinite min width fill a bounded row", () => {
    const btn = createWidgetNode("Button");
    btn.props.minWidth = "infinity";
    expect(measureFill(btn, SCREEN_CONSTRAINTS).w).toBe(true);
    expect(measureFill(btn, { boundedW: false, boundedH: true }).w).toBe(false);
  });

  it("reports diagnostics inside a component instance on the instance itself", () => {
    const doc = createSampleProject();
    const inner: WidgetNode = node({
      id: "cmp-list",
      type: "ListView",
      props: { scrollDirection: "vertical", shrinkWrap: false, itemSpacing: 0 },
      children: [],
    });
    doc.components = [{ id: "cmp_scroll", name: "Scroller", root: inner, exposedProps: [] }];
    doc.screens[0].root.children = [{ id: "inst", type: "ComponentInstance", props: { componentId: "cmp_scroll", overrides: {} }, children: [] }];
    const found = validateLayout(doc).find((d) => d.code === "layout/unbounded-scroll");
    expect(found?.nodeId).toBe("inst");
  });
});

describe("tight constraints through wrappers (Flutter parity)", () => {
  const withProps = (type: "Button" | "SizedBox" | "Container" | "Padding" | "Expanded" | "Row", props: Record<string, unknown>, children: WidgetNode[] = []): WidgetNode => {
    const base = createWidgetNode(type);
    return { ...base, props: { ...(base as { props: object }).props, ...props }, children } as WidgetNode;
  };
  /** Fill of the button at the end of a wrapper chain, walking down with the real constraint rules. */
  const buttonFill = (chain: WidgetNode[], button: WidgetNode, start = SCREEN_CONSTRAINTS) => {
    let c = start;
    const path = [...chain, button];
    path.slice(1).forEach((child, i) => {
      const parent = path[i];
      c = childConstraints(parent, child, c);
      // A flex parent's tightness is applied by the renderer when it hands constraints on.
      if (parent.type === "Expanded") c = { ...c, tightW: true };
    });
    return measureFill(button, c);
  };
  const button = (props: Record<string, unknown> = {}) => withProps("Button", props);
  const column = () => createWidgetNode("Column");

  it("stretches a button inside SizedBox(width: infinity), with or without Padding around the button", () => {
    const sized = withProps("SizedBox", { width: "infinity", height: 48 });
    expect(buttonFill([column(), sized], button()).w).toBe(true);
    expect(buttonFill([column(), sized, withProps("Padding", { padding: { top: 0, right: 16, bottom: 0, left: 16 } })], button()).w).toBe(true);
  });

  it("stretches a fixed-size SizedBox/Container child on both axes, but not behind an alignment", () => {
    expect(buttonFill([column(), withProps("SizedBox", { width: 200, height: 60 })], button())).toEqual({ w: true, h: true });
    expect(buttonFill([column(), withProps("Container", { width: 200, height: 60 })], button())).toEqual({ w: true, h: true });
    expect(buttonFill([column(), withProps("Container", { width: 200, height: 60, alignment: "center" })], button())).toEqual({ w: false, h: false });
  });

  it("stretches a button in Expanded, and keeps doing so when Padding or a sized box sits between", () => {
    const row = createWidgetNode("Row");
    const expanded = createWidgetNode("Expanded");
    expect(buttonFill([row, expanded], button()).w).toBe(true);
    expect(buttonFill([row, expanded, withProps("Padding", { padding: { top: 8, right: 8, bottom: 8, left: 8 } })], button()).w).toBe(true);
    expect(buttonFill([row, expanded, withProps("Container", { color: undefined })], button()).w).toBe(true);
  });

  it("does not stretch a plain button in a Column (loose constraints)", () => {
    expect(buttonFill([column(), withProps("Padding", { padding: { top: 8, right: 8, bottom: 8, left: 8 } })], button()).w).toBe(false);
  });

  it("flags a minWidth: infinity button directly in a Row, and accepts it in a Column or an Expanded", () => {
    const wide = withProps("Button", { minWidth: "infinity" });
    const inRow = build(
      (d) => insertNode(d, { parentId: d.screens[0].root.id, node: withProps("Row", {}, [wide]) }),
    );
    expect(validateLayout(inRow).some((d) => d.code === "layout/infinite-in-unbounded")).toBe(true);
    const inExpanded = build((d) => insertNode(d, { parentId: d.screens[0].root.id, node: withProps("Row", {}, [withProps("Expanded", {}, [wide])]) }));
    expect(validateLayout(inExpanded).some((d) => d.code === "layout/infinite-in-unbounded")).toBe(false);
    const inColumn = build((d) => insertNode(d, { parentId: d.screens[0].root.id, node: wide }));
    expect(validateLayout(inColumn).some((d) => d.code === "layout/infinite-in-unbounded")).toBe(false);
  });
});
