import { describe, expect, it } from "vitest";
import {
  actionSchema,
  functionNameError,
  getWidgetDefinition,
  isExposableControl,
  locateNodeInProject,
  parseProject,
  validateInvariants,
} from "@/core/document";
import { generateDart } from "@/core/codegen";
import { createSampleProject } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { deleteScreen } from "./screen-commands";
import { setNodeProp } from "./node-commands";

const doc = createShowcaseProject();
describe("action schema", () => {
  it("accepts the three action kinds", () => {
    expect(actionSchema.safeParse({ type: "back" }).success).toBe(true);
    expect(actionSchema.safeParse({ type: "navigate", screenId: "scr_a", mode: "replace" }).success).toBe(true);
    expect(actionSchema.safeParse({ type: "call", name: "onLogin" }).success).toBe(true);
  });

  it("rejects bad Dart function names and unknown shapes", () => {
    for (const name of ["Login", "1go", "on-login", "", "class", "print", "main"]) {
      expect(actionSchema.safeParse({ type: "call", name }).success, name).toBe(false);
    }
    expect(functionNameError("onLogin")).toBeNull();
    expect(actionSchema.safeParse({ type: "navigate", screenId: "x", mode: "pop" }).success).toBe(false);
    expect(actionSchema.safeParse({ type: "back", extra: 1 }).success).toBe(false);
  });

  it("is a component-exposable control (as a callback parameter)", () => {
    const control = getWidgetDefinition("Button").properties.find((p) => p.path === "onPressed")?.control;
    expect(control?.kind).toBe("action");
    expect(control && isExposableControl(control)).toBe(true);
  });
});

describe("action references", () => {
  it("the showcase is a valid document with navigation between screens", () => {
    expect(validateInvariants(doc)).toEqual([]);
    expect(parseProject(JSON.parse(JSON.stringify(doc))).ok).toBe(true);
  });

  it("refuses navigating to a screen that does not exist", () => {
    const result = setNodeProp(doc, "s-btn", "onPressed", { type: "navigate", screenId: "scr_nope", mode: "push" });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.message).toContain("unknown screen");
  });

  it("flags an imported document that navigates to a missing screen", () => {
    const broken = structuredClone(doc);
    broken.screens = broken.screens.filter((s) => s.id !== "scr_details");
    expect(validateInvariants(broken).some((i) => i.message.includes('unknown screen "scr_details"'))).toBe(true);
  });

  it("rejects a navigate action on widgets that only take function calls", () => {
    expect(setNodeProp(doc, "s-switch", "onChanged", { type: "back" }).ok).toBe(false);
    expect(setNodeProp(doc, "s-switch", "onChanged", { type: "call", name: "onSwitch" }).ok).toBe(true);
  });

  it("clears navigation actions when their screen is deleted, leaving other actions alone", () => {
    const result = deleteScreen(doc, "scr_details");
    if (!result.ok) throw new Error(result.error.message);
    const btn = locateNodeInProject(result.doc, "s-btn")?.node;
    expect(btn?.type === "Button" && btn.props.onPressed).toBeFalsy();
    const like = locateNodeInProject(result.doc, "s-ib")?.node;
    expect(like?.type === "IconButton" && like.props.onPressed).toEqual({ type: "call", name: "onLike" });
    expect(validateInvariants(result.doc)).toEqual([]);
  });
});

describe("action codegen", () => {
  const dart = (d = doc) => generateDart(d);
  const text = (path: string, d = doc) => dart(d).files.find((f) => f.path === path)?.content ?? "";

  it("generates navigation, back, and tear-offs without diagnostics", () => {
    expect(dart().diagnostics).toEqual([]);
    const screen = text("lib/features/showcase/presentation/showcase_screen.dart");
    expect(screen).toContain("import 'package:go_router/go_router.dart';");
    expect(screen).toContain("onPressed: () => context.push('/details')");
    expect(screen).toContain("onChanged: (value) => onAlertsChanged(ref, value)");
    expect(text("lib/features/details/presentation/details_screen.dart")).toContain("() => context.pop()");
    expect(text("lib/features/details/presentation/details_screen.dart")).toContain("context.pushReplacement('/')");
  });

  it("emits one stub per function, deduplicated, with the right parameters", () => {
    // Called only from the showcase screen → its feature; `onBuy` is called inside a component → shared.
    const stubs = text("lib/features/showcase/application/showcase_actions.dart");
    expect(stubs).toContain("void onEmailChanged(WidgetRef ref, String value) {");
    expect(stubs).toContain("void onAlertsChanged(WidgetRef ref, bool? value) {");
    expect(stubs.match(/void onLike\(/g)).toHaveLength(1);
    expect(text("lib/shared/actions/shared_actions.dart")).toContain("void onBuy(WidgetRef ref) {");
  });

  it("does not emit the actions file or import when nothing calls a function", () => {
    const plain = structuredClone(doc);
    for (const id of ["s-ib", "s-switch", "s-field", "s-slider", "s-tap-text", "s-radio"]) {
      const node = locateNodeInProject(plain, id)?.node;
      if (node && node.type !== "Unsupported") {
        const props = node.props as Record<string, unknown>;
        delete props.onPressed;
        delete props.onChanged;
        delete props.onSubmitted;
        delete props.onTap;
      }
    }
    plain.components = [];
    plain.screens.forEach((screen) => delete screen.scaffold);
    plain.screens[0].root.children = plain.screens[0].root.children.filter((c) => c.type !== "ComponentInstance");
    expect(dart(plain).files.some((f) => f.path.endsWith("_actions.dart"))).toBe(false);
  });

  it("reports one function name used with two different signatures", () => {
    const clash = structuredClone(doc);
    const field = locateNodeInProject(clash, "s-field")?.node;
    if (field?.type !== "TextField") throw new Error("missing field");
    field.props.onChanged = { type: "call", name: "onLike" }; // onLike is also a no-argument button handler
    expect(dart(clash).diagnostics.some((d) => d.code === "codegen/action-signature")).toBe(true);
  });

  it("adds go_router, routes and an App widget for multi-screen projects, with the first screen at '/'", () => {
    const result = dart();
    const paths = result.files.map((f) => f.path);
    expect(paths).toEqual(expect.arrayContaining(["lib/core/router/app_router.dart", "lib/app.dart", "lib/core/theme/app_theme.dart"]));
    expect(text("lib/core/router/app_router.dart")).toContain("GoRoute(path: '/details'");
    const manifest = JSON.parse(text("flutter_ui_studio_manifest.json"));
    expect(manifest.dependencies.packages).toEqual(["flutter_riverpod", "go_router"]);
    expect(manifest.routes).toEqual([
      { path: "/", class: "ShowcaseScreen" },
      { path: "/settings", class: "SettingsScreen" },
      { path: "/product/:id", class: "ProductScreen" },
      { path: "/settings/profile", class: "ProfileScreen" },
      { path: "/details", class: "DetailsScreen" },
    ]);
  });

  it("emits no router, app file or package for a single screen without navigation or app theme", () => {
    const sample = createSampleProject();
    const result = dart(sample);
    expect(result.files.some((f) => f.path === "lib/core/router/app_router.dart" || f.path === "lib/app.dart")).toBe(false);
    expect(JSON.parse(text("flutter_ui_studio_manifest.json", sample)).dependencies.packages).toEqual([]);
  });

  it("uses MaterialApp.home for a single screen with an app theme", () => {
    const sample = createSampleProject();
    sample.theme.app = { seedColor: "#00796B", themeMode: "dark", useMaterial3: false };
    expect(text("lib/core/theme/app_theme.dart", sample)).toContain("useMaterial3: false");
    expect(text("lib/core/theme/app_theme.dart", sample)).toContain("ThemeMode.dark");
    const app = text("lib/app.dart", sample);
    expect(app).toContain("home: const HomeScreen()");
    expect(app).not.toContain("go_router");
  });
});
