import { describe, expect, it } from "vitest";
import { generateDart } from "@/core/codegen";
import { dataRow, dataSetSchema, fillPlaceholders, findNode, parseProject, validateInvariants } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { setNodeProp } from "./node-commands";

const doc = createShowcaseProject();
const screen = () => generateDart(doc).files.find((f) => f.path === "lib/features/showcase/presentation/showcase_screen.dart")?.content ?? "";

describe("sample data schema", () => {
  it("validates field names, uniqueness, row width and size", () => {
    const ok = { fields: ["title", "price"], rows: [["a", "b"]] };
    expect(dataSetSchema.safeParse(ok).success).toBe(true);
    expect(dataSetSchema.safeParse({ ...ok, fields: ["Title", "price"] }).success).toBe(false);
    expect(dataSetSchema.safeParse({ ...ok, fields: ["a", "a"], rows: [["1", "2"]] }).success).toBe(false);
    expect(dataSetSchema.safeParse({ ...ok, rows: [["only one"]] }).success).toBe(false);
    expect(dataSetSchema.safeParse({ fields: [], rows: [] }).success).toBe(false);
    expect(dataSetSchema.safeParse({ fields: ["a"], rows: Array(51).fill(["x"]) }).success).toBe(false);
  });

  it("fills placeholders and leaves unknown ones as written", () => {
    const row = dataRow(ok2(), 0);
    expect(fillPlaceholders("Hi {{ name }}, {{nope}}", row)).toBe("Hi Ann, {{nope}}");
    expect(fillPlaceholders("x {{name}}", undefined)).toBe("x {{name}}");
  });
});
const ok2 = () => ({ fields: ["name"], rows: [["Ann"]] });

describe("list/grid with data", () => {
  it("is a valid document that survives save/load, and the editor refuses a bad data set", () => {
    expect(validateInvariants(doc)).toEqual([]);
    expect(parseProject(JSON.parse(JSON.stringify(doc))).ok).toBe(true);
    expect(setNodeProp(doc, "s-data-list", "data", { fields: ["a"], rows: [["1", "2"]] }).ok).toBe(false);
    const cleared = setNodeProp(doc, "s-data-list", "data", undefined);
    expect(cleared.ok).toBe(true);
  });

  it("exports ListView.separated / GridView.builder with file-level row constants and interpolation", () => {
    const src = screen().replace(/\s+/g, " ");
    expect(src).toContain("ListView.separated( itemCount: _rows1.length");
    expect(src).toContain("Text('${_rows1[index]['title']}')");
    expect(src).toContain("'Only ${_rows1[index]['price']}'");
    expect(src).toContain("GridView.builder( gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(");
    expect(src).toContain("Text('${_rows2[index]['name']}')");
    expect(screen()).toContain("{'title': 'It\\'s a \"quote\" & \\$5', 'price': '\\$0'},"); // escaped values
    expect(generateDart(doc).diagnostics).toEqual([]);
  });

  it("uses ListView.builder without spacing, and plain ListView again once the data is cleared", () => {
    const noGap = setNodeProp(doc, "s-data-list", "itemSpacing", 0);
    if (!noGap.ok) throw new Error(noGap.error.message);
    expect(generateDart(noGap.doc).files.find((f) => f.path.endsWith("showcase_screen.dart"))?.content).toContain("ListView.builder(");
    const cleared = setNodeProp(doc, "s-data-list", "data", undefined);
    if (!cleared.ok) throw new Error(cleared.error.message);
    expect(generateDart(cleared.doc).files.find((f) => f.path.endsWith("showcase_screen.dart"))?.content).not.toContain("ListView.separated");
  });

  it("warns about unknown placeholders, extra template children and a missing template", () => {
    const bad = structuredClone(doc);
    const price = findNode(bad.screens[0].root, "s-data-price");
    if (price?.type === "Text") price.props.text = "Only {{ghost}}";
    const list = findNode(bad.screens[0].root, "s-data-list");
    list?.children.push({ id: "s-extra", type: "Text", props: { text: "extra" }, children: [] });
    const grid = findNode(bad.screens[0].root, "s-data-grid");
    if (grid) grid.children = [];
    const codes = generateDart(bad).diagnostics.map((d) => d.code);
    expect(codes).toEqual(expect.arrayContaining(["codegen/unknown-field", "codegen/extra-template-children", "codegen/missing-template"]));
  });

  it("nests builders with distinct index variables", () => {
    const nested = structuredClone(doc);
    const list = findNode(nested.screens[0].root, "s-data-list");
    const row = list?.children[0];
    if (row) {
      row.children.push({
        id: "s-inner",
        type: "ListView",
        props: { scrollDirection: "horizontal", shrinkWrap: true, itemSpacing: 0, data: { fields: ["tag"], rows: [["x"], ["y"]] } },
        children: [{ id: "s-inner-t", type: "Text", props: { text: "{{tag}}" }, children: [] }],
      });
    }
    const out = generateDart(nested).files.find((f) => f.path.endsWith("showcase_screen.dart"))?.content ?? "";
    expect(out).toContain("(context, index2) =>");
    expect(out).toContain("_rows2[index2]['tag']");
  });
});
