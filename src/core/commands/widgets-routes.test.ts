import { describe, expect, it } from "vitest";
import { generateDart } from "@/core/codegen";
import { createWidgetNode, parseProject, validateInvariants } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { validateLayout } from "@/core/layout";
import { insertNode, setNodeProp } from "./node-commands";
import { deleteScreen, setScreenRoute } from "./screen-commands";

const doc = createShowcaseProject();
const file = (d = doc, path = "lib/screens/showcase_screen.dart") => generateDart(d).files.find((f) => f.path === path)?.content ?? "";

describe("Slider", () => {
  it("mirrors Flutter's assertions (min <= max, value in range)", () => {
    expect(setNodeProp(doc, "s-slider", "value", 150).ok).toBe(false);
    expect(setNodeProp(doc, "s-slider", "min", 200).ok).toBe(false);
    expect(setNodeProp(doc, "s-slider", "value", 50).ok).toBe(true);
    expect(setNodeProp(doc, "s-slider", "divisions", 0).ok).toBe(false);
  });

  it("exports Slider with a typed onChanged stub", () => {
    expect(file().replace(/\s+/g, " ")).toContain("Slider( value: 30, onChanged: (value) => onVolume(value, 'music', 0.5), max: 100, divisions: 10");
    expect(file(doc, "lib/actions/app_actions.dart")).toContain("void onVolume(double value, String arg1, double arg2) {");
    expect(generateDart(doc).diagnostics).toEqual([]);
  });
});

describe("ListTile and Slider layout", () => {
  it("need a bounded width: flagged in a Row, fine in a Column", () => {
    const base = structuredClone(doc);
    base.screens[0].root.children = [];
    const row = { ...createWidgetNode("Row"), children: [createWidgetNode("ListTile"), createWidgetNode("Slider")] };
    const inRow = insertNode(base, { parentId: base.screens[0].root.id, node: row });
    if (!inRow.ok) throw new Error(inRow.error.message);
    const codes = validateLayout(inRow.doc).filter((d) => d.code === "layout/unbounded-width");
    expect(codes).toHaveLength(2);
    const inCol = insertNode(base, { parentId: base.screens[0].root.id, node: createWidgetNode("ListTile") });
    if (!inCol.ok) throw new Error(inCol.error.message);
    expect(validateLayout(inCol.doc).filter((d) => d.code === "layout/unbounded-width")).toEqual([]);
  });
});

describe("onTap on Container, Text, Image, Icon, Card", () => {
  it("wraps the widget in a GestureDetector, checks the target screen, and clears it with the screen", () => {
    expect(file().replace(/\s+/g, " ")).toContain("GestureDetector( onTap: () => onTerms('terms', 2, true), child: Text( 'Terms of use'");
    expect(setNodeProp(doc, "s-tap-text", "onTap", { type: "navigate", screenId: "nope", mode: "push" }).ok).toBe(false);
    const nav = setNodeProp(doc, "s-tap-text", "onTap", { type: "navigate", screenId: "scr_details", mode: "push" });
    if (!nav.ok) throw new Error(nav.error.message);
    const removed = deleteScreen(nav.doc, "scr_details");
    if (!removed.ok) throw new Error(removed.error.message);
    expect(JSON.stringify(removed.doc.screens[0].root)).not.toContain('"scr_details"');
    expect(validateInvariants(removed.doc)).toEqual([]);
  });

  it("a widget without onTap is not wrapped", () => {
    expect(file().match(/GestureDetector/g)).toHaveLength(1);
  });
});

describe("custom screen routes", () => {
  it("exports explicit paths, keeps derived ones collision-free, and uses the first screen for initialLocation", () => {
    const router = file(doc, "lib/router/app_router.dart");
    expect(router).toContain("GoRoute(path: '/settings/profile', builder: (context, state) => const ProfileScreen())");
    expect(router).toContain("initialLocation: '/'");
    expect(router).toContain("GoRoute(path: '/details'");
    const manifest = JSON.parse(file(doc, "flutter_ui_studio_manifest.json"));
    expect(manifest.routes.map((r: { path: string }) => r.path)).toContain("/settings/profile");
  });

  it("validates path shape, uniqueness and the home route", () => {
    const id = doc.screens[1].id; // Profile (has the explicit route)
    for (const bad of ["login", "/login?x=1", "/a b", "/:id", "//x"]) expect(setScreenRoute(doc, id, bad).ok, bad).toBe(false);
    expect(setScreenRoute(doc, id, "/settings/profile").ok).toBe(true);
    expect(setScreenRoute(doc, "scr_details", "/settings/profile").ok).toBe(false); // taken
    expect(setScreenRoute(doc, "scr_details", "/").ok).toBe(false); // home belongs to the first screen
    const home = setScreenRoute(doc, doc.screens[0].id, "/home");
    if (!home.ok) throw new Error(home.error.message);
    expect(file(home.doc, "lib/router/app_router.dart")).toContain("initialLocation: '/home'");
    expect(setScreenRoute(home.doc, "scr_details", "/").ok).toBe(true); // allowed once the first screen moved
    expect(setScreenRoute(doc, id, undefined).ok).toBe(true);
  });

  it("flags duplicate or malformed routes in imported files", () => {
    const broken = structuredClone(doc);
    broken.screens[2].route = "/settings/profile";
    expect(validateInvariants(broken).some((i) => i.message.includes("already used"))).toBe(true);
    const malformed = JSON.parse(JSON.stringify(doc));
    malformed.screens[2].route = "no-slash";
    expect(parseProject(malformed).ok).toBe(false);
  });
});

describe("action arguments", () => {
  it("passes literal arguments, typed in the stub, after the event value", () => {
    expect(file().replace(/\s+/g, " ")).toContain("onTap: () => onTerms('terms', 2, true)");
    expect(file(doc, "lib/actions/app_actions.dart")).toContain("void onTerms(String arg1, int arg2, bool arg3) {");
  });

  it("validates arguments: at most 4, finite numbers, known types", () => {
    const call = (args: unknown) => setNodeProp(doc, "s-tap-text", "onTap", { type: "call", name: "onTerms", args });
    expect(call([{ type: "string", value: "a" }]).ok).toBe(true);
    expect(call(Array(5).fill({ type: "string", value: "a" })).ok).toBe(false);
    expect(call([{ type: "number", value: Number.POSITIVE_INFINITY }]).ok).toBe(false);
    expect(call([{ type: "list", value: [] }]).ok).toBe(false);
    expect(call([{ type: "string", value: "it's $x" }]).ok).toBe(true);
  });

  it("escapes string arguments and flags one function used with different parameter lists", () => {
    const tricky = setNodeProp(doc, "s-tap-text", "onTap", { type: "call", name: "onTerms", args: [{ type: "string", value: "it's ${x}" }] });
    if (!tricky.ok) throw new Error(tricky.error.message);
    expect(file(tricky.doc)).toContain("onTerms('it\\'s \\${x}')");
    const clash = setNodeProp(doc, "s-ib", "onPressed", { type: "call", name: "onTerms" });
    if (!clash.ok) throw new Error(clash.error.message);
    expect(generateDart(clash.doc).diagnostics.some((d) => d.code === "codegen/action-signature")).toBe(true);
  });
});

describe("gradients and per-side borders", () => {
  it("exports radial and sweep gradients and Border(top:, …)", () => {
    const src = file().replace(/\s+/g, " ");
    expect(src).toContain("RadialGradient( center: Alignment.center, radius: 0.7,");
    expect(src).toContain("SweepGradient( center: Alignment.center,");
    expect(src).toContain("border: Border( bottom: BorderSide(color: AppColors.primary, width: 2), left: BorderSide(color: Color(0xFFB3261E), width: 4), )");
  });

  it("mirrors Flutter's assertions for borders", () => {
    expect(setNodeProp(doc, "s-sides", "decoration.borderRadius", 8).ok).toBe(false); // radius needs a uniform border
    expect(setNodeProp(doc, "s-sides", "decoration.shape", "circle").ok).toBe(false);
    expect(setNodeProp(doc, "s-sides", "decoration.border", { width: 1, color: { hex: "#000000" } }).ok).toBe(false); // uniform xor per-side
    expect(setNodeProp(doc, "s-radial", "decoration.gradient.radius", 0.3).ok).toBe(true);
    const linear = setNodeProp(doc, "s-radial", "decoration.gradient.kind", "linear");
    expect(linear.ok).toBe(false); // radius only applies to radial
  });
});

describe("RadioGroup", () => {
  it("exports RadioGroup + RadioListTile, a typed stub, and raises the Flutter floor to 3.32", () => {
    const src = file().replace(/\s+/g, " ");
    expect(src).toContain("RadioGroup<String>( groupValue: 'Medium', onChanged: onSizeChanged, child: Column(");
    expect(src).toContain("RadioListTile<String>( value: 'Small', title: Text('Small'), activeColor: AppColors.primary, )");
    expect(file(doc, "lib/actions/app_actions.dart")).toContain("void onSizeChanged(String? value) {");
    expect(JSON.parse(file(doc, "flutter_ui_studio_manifest.json")).minFlutterVersion).toBe("3.32");
    const project = generateDart(doc, { project: true }).files.find((f) => f.path === "pubspec.yaml")?.content ?? "";
    expect(project).toContain('sdk: ">=3.8.0 <4.0.0"');
  });

  it("does not raise the floor for projects without it", () => {
    const plain = structuredClone(doc);
    plain.screens[0].root.children = plain.screens[0].root.children.filter((c) => c.id !== "s-radio");
    expect(JSON.parse(file(plain, "flutter_ui_studio_manifest.json")).minFlutterVersion).toBe("3.27");
  });

  it("validates: 2-10 unique options, selected in range", () => {
    expect(setNodeProp(doc, "s-radio", "options", ["Only"]).ok).toBe(false);
    expect(setNodeProp(doc, "s-radio", "options", ["A", "A"]).ok).toBe(false);
    expect(setNodeProp(doc, "s-radio", "selected", 3).ok).toBe(false);
    expect(setNodeProp(doc, "s-radio", "options", ["A", "B", "C", "D"]).ok).toBe(true);
  });

  it("needs a bounded width like ListTile", () => {
    const base = structuredClone(doc);
    base.screens[0].root.children = [];
    const row = { ...createWidgetNode("Row"), children: [createWidgetNode("RadioGroup")] };
    const r = insertNode(base, { parentId: base.screens[0].root.id, node: row });
    if (!r.ok) throw new Error(r.error.message);
    expect(validateLayout(r.doc).some((d) => d.code === "layout/unbounded-width")).toBe(true);
  });
});
