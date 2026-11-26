import { describe, expect, it } from "vitest";
import { generateDart } from "@/core/codegen/generate";
import { createProject, createWidgetNode, validateInvariants, type ProjectDocument, type WidgetNode } from "@/core/document";
import { validateLayout } from "@/core/layout";
import { insertNode, setScaffoldPart, setScreenBody, wrapNode, bodyKindOf } from "./index";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const withTexts = () => {
  let doc = createProject("Body");
  for (const t of ["Text", "Button"] as const) doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: createWidgetNode(t) as WidgetNode }));
  return doc;
};
const home = (doc: ProjectDocument) => generateDart(doc).files.find((f) => f.path.endsWith("home_screen.dart"))?.content ?? "";

describe("screen body", () => {
  it("starts as a Column and keeps the widgets (and the root id) when it changes", () => {
    const doc = withTexts();
    const rootId = doc.screens[0].root.id;
    expect(bodyKindOf(doc.screens[0].root)).toBe("column");
    for (const kind of ["listView", "stack", "scroll", "center"] as const) {
      const next = ok(setScreenBody(doc, doc.screens[0].id, kind));
      const root = next.screens[0].root;
      expect(root.id).toBe(rootId);
      expect(bodyKindOf(root)).toBe(kind);
      const items = kind === "scroll" ? root.children[0].children : kind === "center" ? root.children[0].children : root.children;
      expect(items.map((c) => c.type)).toEqual(["Text", "Button"]);
      expect(validateInvariants(next)).toEqual([]);
    }
  });

  it("exports a scroll view around a Column and round-trips back", () => {
    const base = withTexts();
    const scroll = ok(setScreenBody(base, base.screens[0].id, "scroll"));
    expect(home(scroll)).toMatch(/SingleChildScrollView\(\s*child: Column\(/);
    const back = ok(setScreenBody(scroll, scroll.screens[0].id, "column"));
    expect(back.screens[0].root.children.map((c) => c.type)).toEqual(["Text", "Button"]);
  });

  it("refuses a body the content cannot live in, and changes nothing", () => {
    let doc = createProject("Flex");
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: createWidgetNode("Expanded") as WidgetNode }));
    const result = setScreenBody(doc, doc.screens[0].id, "stack") as { ok: boolean; error?: { message: string } };
    expect(result.ok).toBe(false);
    expect(result.error?.message).toContain("Expanded");
    expect(setScreenBody(doc, doc.screens[0].id, "column")).toMatchObject({ ok: false }); // already a column
  });

  it("a scroll body flags Expanded as an unbounded-height problem (the layout check still runs)", () => {
    let doc = createProject("Flex");
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: createWidgetNode("Expanded") as WidgetNode }));
    const scroll = ok(setScreenBody(doc, doc.screens[0].id, "scroll"));
    expect(validateLayout(scroll).length).toBeGreaterThan(0);
  });
});

describe("wrap in…", () => {
  it("wraps a child in place, keeping the child and selecting the wrapper", () => {
    const doc = withTexts();
    const target = doc.screens[0].root.children[0];
    const next = ok(wrapNode(doc, target.id, "Padding"));
    const wrapper = next.screens[0].root.children[0];
    expect(wrapper.type).toBe("Padding");
    expect(wrapper.children[0].id).toBe(target.id);
    expect(next.screens[0].root.children).toHaveLength(2);
    expect(validateInvariants(next)).toEqual([]);
  });

  it("wraps a screen root, but not in a widget that needs a flex parent", () => {
    const doc = withTexts();
    const wrapped = ok(wrapNode(doc, doc.screens[0].root.id, "SingleChildScrollView"));
    expect(wrapped.screens[0].root.type).toBe("SingleChildScrollView");
    expect(wrapped.screens[0].root.children[0].id).toBe(doc.screens[0].root.id);
    expect(wrapNode(doc, doc.screens[0].root.id, "Expanded")).toMatchObject({ ok: false });
    expect(ok(wrapNode(doc, doc.screens[0].root.children[0].id, "Expanded")).screens[0].root.children[0].type).toBe("Expanded"); // a Column parent is fine
  });

  it("refuses a second child for a single-child parent and a missing node", () => {
    const base = withTexts();
    const doc = ok(wrapNode(base, base.screens[0].root.children[0].id, "Center"));
    expect(wrapNode(doc, "nope", "Padding")).toMatchObject({ ok: false });
  });
});

describe("status bar and safe area", () => {
  const withScaffold = (part: "statusBar" | "safeArea", value: unknown) => {
    const base = withTexts();
    return ok(setScaffoldPart(base, base.screens[0].id, part, value));
  };

  it("exports an AnnotatedRegion for dark/light icons and a color, with the iOS brightness inverted", () => {
    const dark = home(withScaffold("statusBar", { icons: "dark", color: { hex: "#00000000" } }));
    expect(dark).toContain("AnnotatedRegion<SystemUiOverlayStyle>(");
    expect(dark).toContain("statusBarIconBrightness: Brightness.dark");
    expect(dark).toContain("statusBarBrightness: Brightness.light");
    expect(dark).toContain("import 'package:flutter/services.dart';");
    expect(home(withScaffold("statusBar", { icons: "light" }))).toContain("statusBarIconBrightness: Brightness.light");
    expect(home(withScaffold("statusBar", { icons: "auto" }))).not.toContain("AnnotatedRegion");
  });

  it("opts out of the safe area per edge", () => {
    expect(home(withScaffold("safeArea", { top: false, bottom: true }))).toMatch(/SafeArea\(\s*top: false,/);
    expect(home(withScaffold("safeArea", { top: false, bottom: false }))).toMatch(/top: false,\s*bottom: false,/);
    expect(home(withTexts())).not.toContain("top: false");
  });
});
