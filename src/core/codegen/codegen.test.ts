import { describe, expect, it } from "vitest";
import { createProject, createSampleProject, createWidgetNode, type ProjectDocument } from "@/core/document";
import { insertNode } from "@/core/commands";
import { call, list, named, positional, printExpr, raw } from "./dart-ast";
import { generateDart } from "./generate";
import { dartEdgeInsets, dartNumber, dartString, toCamelCase, toPascalCase } from "./serializers";

const text = (e: ReturnType<typeof dartString>) => printExpr(e, 0, 0);

describe("serializers", () => {
  it("escapes Dart strings correctly", () => {
    expect(text(dartString("Hello"))).toBe("'Hello'");
    expect(text(dartString("it's $5 \\ done"))).toBe("'it\\'s \\$5 \\\\ done'");
    expect(text(dartString("a\nb\tc\r"))).toBe("'a\\nb\\tc\\r'");
    expect(text(dartString("bell\u0007"))).toBe("'bell\\u{7}'");
    expect(text(dartString("emoji 😀 é"))).toBe("'emoji 😀 é'");
    expect(text(dartString("${injected}"))).toBe("'\\${injected}'");
  });

  it("serializes numbers without exponent form", () => {
    expect(text(dartNumber(8))).toBe("8");
    expect(text(dartNumber(8.5))).toBe("8.5");
    expect(text(dartNumber(-0))).toBe("0");
    expect(text(dartNumber(1e21))).toBe("1000000000000000000000");
    expect(text(dartNumber(1e-7))).toBe("0.0000001");
    expect(() => dartNumber(Number.NaN)).toThrow();
  });

  it("chooses the shortest EdgeInsets constructor", () => {
    expect(text(dartEdgeInsets({ top: 0, right: 0, bottom: 0, left: 0 }))).toBe("EdgeInsets.zero");
    expect(text(dartEdgeInsets({ top: 8, right: 8, bottom: 8, left: 8 }))).toBe("EdgeInsets.all(8)");
    expect(text(dartEdgeInsets({ top: 4, right: 16, bottom: 4, left: 16 }))).toBe("EdgeInsets.symmetric(horizontal: 16, vertical: 4)");
    expect(text(dartEdgeInsets({ top: 1, right: 0, bottom: 3, left: 2 }))).toBe("EdgeInsets.only(left: 2, top: 1, bottom: 3)");
  });

  it("builds valid identifiers", () => {
    expect(toCamelCase("Primary Color")).toBe("primaryColor");
    expect(toCamelCase("class")).toBe("classValue");
    expect(toCamelCase("9 lives")).toBe("v9Lives");
    expect(toCamelCase("!!!", "color")).toBe("color");
    expect(toPascalCase("my home page")).toBe("MyHomePage");
  });
});

describe("printer", () => {
  it("stays inline when it fits and breaks with trailing commas when it does not", () => {
    expect(printExpr(call("Text", [positional(raw("'Hi'"))]), 0, 0)).toBe("Text('Hi')");
    const long = call("Column", [named("children", list(Array.from({ length: 4 }, (_, i) => call("Text", [positional(raw(`'Item number ${i}'`))]))))]);
    const out = printExpr(long, 0, 0);
    expect(out).toContain("children: [\n");
    expect(out.split("\n").every((l) => l.length <= 80)).toBe(true);
    expect(out.endsWith("\n)")).toBe(true);
  });
});

describe("generateDart", () => {
  it("is deterministic", () => {
    const doc = createSampleProject();
    expect(generateDart(doc)).toEqual(generateDart(doc));
  });

  it("matches the golden output for the sample project", async () => {
    const result = generateDart(createSampleProject());
    expect(result.diagnostics).toEqual([]);
    const byPath = Object.fromEntries(result.files.map((f) => [f.path, f.content]));
    await expect(byPath["lib/features/home/presentation/home_screen.dart"]).toMatchFileSnapshot("./__golden__/home_screen.dart");
    await expect(byPath["lib/core/theme/app_tokens.dart"]).toMatchFileSnapshot("./__golden__/app_tokens.dart");
    await expect(byPath["flutter_ui_studio_manifest.json"]).toMatchFileSnapshot("./__golden__/manifest.json");
  });

  it("omits Flutter defaults and supports SizedBox spacing for older SDKs", () => {
    const doc = createSampleProject();
    const { files } = generateDart(doc, { spacing: "sizedBox" });
    const home = files.find((f) => f.path.endsWith("home_screen.dart"))?.content ?? "";
    expect(home).not.toContain("spacing:");
    expect(home).toContain("SizedBox(height: 12)");
  });

  it("never leaks editor metadata", () => {
    const doc = createSampleProject();
    const named = JSON.parse(JSON.stringify(doc)) as ProjectDocument;
    named.screens[0].root.children[0].editor = { name: "SecretLayerName", hidden: true, locked: true };
    const all = generateDart(named).files.map((f) => f.content).join("\n");
    expect(all).not.toContain("SecretLayerName");
    expect(all).not.toContain("locked");
  });

  it("escapes user text so it cannot inject Dart", () => {
    const doc = createProject("Inject");
    const t = createWidgetNode("Text");
    t.props.text = "'); evil(); //${danger}";
    const res = insertNode(doc, { parentId: doc.screens[0].root.id, node: t });
    if (!res.ok) throw new Error(res.error.message);
    const home = generateDart(res.doc).files.find((f) => f.path.endsWith("home_screen.dart"))?.content ?? "";
    expect(home).toContain("Text('\\'); evil(); //\\${danger}')");
  });

  it("exports TextField icon size and color on the decoration icons", () => {
    const doc = createProject("Icons");
    const field = createWidgetNode("TextField");
    Object.assign(field.props, { prefixIcon: "search", prefixIconSize: 18, prefixIconColor: { hex: "#80FF0000" }, suffixIcon: "visibility", suffixIconSize: 32 });
    const res = insertNode(doc, { parentId: doc.screens[0].root.id, node: field });
    if (!res.ok) throw new Error(res.error.message);
    const home = generateDart(res.doc).files.find((f) => f.path.endsWith("home_screen.dart"))?.content ?? "";
    expect(home).toMatch(/prefixIcon: Icon\(\s*Icons\.search,\s*size: 18,\s*color: Color\(0x80FF0000\)/);
    expect(home).toMatch(/suffixIcon: Icon\(\s*Icons\.visibility,\s*size: 32/);
  });

  it("emits a diagnostic and a placeholder for unsupported widgets", () => {
    const doc = createSampleProject() as unknown as { screens: { root: { children: unknown[] } }[] };
    doc.screens[0].root.children.push({ id: "u1", type: "Unsupported", originalType: "HoloGrid", raw: {}, children: [] });
    const result = generateDart(doc as unknown as ProjectDocument);
    expect(result.diagnostics.some((d) => d.code === "codegen/unsupported-widget" && d.nodeId === "u1")).toBe(true);
    expect(result.files.find((f) => f.path.endsWith("home_screen.dart"))?.content).toContain("SizedBox.shrink()");
  });

  it("gives colliding screen names unique classes and files", () => {
    const doc = JSON.parse(JSON.stringify(createSampleProject())) as ProjectDocument;
    doc.screens.push({ ...JSON.parse(JSON.stringify(doc.screens[0])), id: "scr_2", root: { ...doc.screens[0].root, id: "r2", children: [] } });
    const paths = generateDart(doc).files.map((f) => f.path);
    expect(paths).toContain("lib/features/home/presentation/home_screen.dart");
    expect(paths).toContain("lib/features/home_screen2/presentation/home_screen2.dart");
  });
});
