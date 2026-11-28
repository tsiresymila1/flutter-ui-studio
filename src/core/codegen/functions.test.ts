import { describe, expect, it } from "vitest";
import { addScreen, addFunction, addVariable, insertNode, updateFunction } from "@/core/commands";
import { createProject, createWidgetNode, type ProjectDocument, type WidgetNode } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const btn = (name: string, label = name): WidgetNode => {
  const n = createWidgetNode("Button") as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, label, onPressed: { type: "call", name } } } as WidgetNode;
};
const put = (doc: ProjectDocument, node: WidgetNode, screen = 0) => ok(insertNode(doc, { parentId: doc.screens[screen].root.id, node }));
const body = (doc: ProjectDocument, id: string, text: string) => ok(updateFunction(doc, doc.functions?.find((f) => f.name === id)?.id ?? "", { body: text }));
const file = (doc: ProjectDocument, path: string, options = {}) => generateDart(doc, options).files.find((f) => f.path === path)?.content ?? "";
const flat = (s: string) => s.replace(/\s+/g, " ");

describe("function bodies", () => {
  it("declares nullable parameters and returns, and passes null arguments", () => {
    let doc = ok(addFunction(createProject("F"), { name: "maybe" }));
    doc = ok(updateFunction(doc, doc.functions![0].id, { params: [{ name: "text", type: "string", nullable: true }], returns: "string", returnsNullable: true }));
    doc = body(doc, "maybe", "  return text;");
    const n = createWidgetNode("Button") as WidgetNode;
    doc = put(doc, { ...n, props: { ...(n as { props: object }).props, label: "Go", onPressed: { type: "call", name: "maybe", args: [{ type: "null" }] } } } as WidgetNode);
    const actions = file(doc, "lib/features/home/application/home_actions.dart");
    expect(actions).toContain("String? maybe(WidgetRef ref, String? text)");
    expect(actions).toContain("return text;");
    expect(flat(file(doc, "lib/features/home/presentation/home_screen.dart"))).toContain("onPressed: () => maybe(ref, null)");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("exports the body, re-indented, in the feature of the only screen that calls it, with ref first", () => {
    let doc = ok(addFunction(createProject("F"), { name: "onLogin" }));
    doc = body(doc, "onLogin", "    final x = 1;\n    if (x > 0) {\n      print('ok');\n    }\n");
    doc = put(doc, btn("onLogin"));
    const out = file(doc, "lib/features/home/application/home_actions.dart");
    expect(out).toContain("import 'package:flutter_riverpod/flutter_riverpod.dart';");
    expect(out).toContain("void onLogin(WidgetRef ref) {\n  final x = 1;\n  if (x > 0) {\n    print('ok');\n  }\n}");
    expect(out).not.toContain("TODO");
    const screen = flat(file(doc, "lib/features/home/presentation/home_screen.dart"));
    expect(screen).toContain("onPressed: () => onLogin(ref)");
    expect(screen).toContain("import '../application/home_actions.dart';");
    expect(screen).toContain("extends ConsumerWidget");
    expect(generateDart(doc).files.some((f) => f.path === "lib/shared/actions/shared_actions.dart")).toBe(false);
  });

  it("puts a function used by two screens, or by a component, into shared_actions.dart", () => {
    let doc = ok(addScreen(createProject("F"), { name: "Other" }));
    doc = ok(addFunction(doc, { name: "both" }));
    doc = put(doc, btn("both"), 0);
    doc = put(doc, btn("both"), 1);
    doc = put(doc, btn("onlyOther"), 1);
    const paths = generateDart(doc).files.map((f) => f.path);
    expect(paths).toContain("lib/shared/actions/shared_actions.dart");
    expect(paths).toContain("lib/features/other/application/other_actions.dart");
    expect(paths).not.toContain("lib/features/home/application/home_actions.dart");
    expect(file(doc, "lib/shared/actions/shared_actions.dart")).toContain("void both(WidgetRef ref) {");
    expect(file(doc, "lib/features/other/application/other_actions.dart")).toContain("void onlyOther(WidgetRef ref) {\n  // TODO: implement onlyOther\n}");
    const router = file(doc, "lib/core/router/app_router.dart");
    expect(router).toContain("import '../../features/home/presentation/home_screen.dart';");
    expect(router).toContain("import '../../features/other/presentation/other_screen.dart';");
    expect(file(doc, "lib/features/home/presentation/home_screen.dart")).toContain("import '../../../shared/actions/shared_actions.dart';");
  });

  it("imports only the state files the body mentions, and the function's own imports", () => {
    let doc = ok(addScreen(createProject("F"), { name: "Other" }));
    doc = ok(addVariable(doc, { name: "status", type: "string" }));
    doc = ok(addVariable(doc, { name: "draft", type: "string", scope: { type: "screen", screenId: doc.screens[1].id } }));
    doc = ok(addFunction(doc, { name: "save", imports: ["package:http/http.dart", "dart:async"] }));
    doc = body(doc, "save", "ref.read(draftProvider.notifier).set('x');\nref.read(statusProvider.notifier).set('saved');");
    doc = ok(addFunction(doc, { name: "plain" }));
    doc = put(doc, btn("save"), 1);
    doc = put(doc, btn("plain"), 1);
    const out = file(doc, "lib/features/other/application/other_actions.dart");
    expect(out).toContain("import 'dart:async';");
    expect(out).toContain("import 'package:http/http.dart';");
    expect(out).toContain("import '../../../shared/state/app_state.dart';");
    expect(out).toContain("import 'other_state.dart';");
    // A feature whose functions mention no provider imports no state file (no unused import).
    let quiet = ok(addFunction(createProject("Q"), { name: "go" }));
    quiet = put(ok(addVariable(quiet, { name: "status", type: "string" })), btn("go"));
    expect(file(quiet, "lib/features/home/application/home_actions.dart")).not.toContain("app_state.dart");
  });

  it("adds imported packages to the pubspec and the manifest, but not the ones already declared", () => {
    let doc = ok(addFunction(createProject("F"), { name: "fetch", imports: ["package:http/http.dart", "package:flutter_riverpod/flutter_riverpod.dart"] }));
    doc = put(doc, btn("fetch"));
    const out = generateDart(doc, { project: true });
    const pubspec = out.files.find((f) => f.path === "pubspec.yaml")?.content ?? "";
    expect(pubspec).toContain("  http: any");
    expect(pubspec.match(/flutter_riverpod/g)).toHaveLength(1);
    const manifest = JSON.parse(out.files.find((f) => f.path === "flutter_ui_studio_manifest.json")?.content ?? "{}");
    expect(manifest.dependencies.packages).toEqual(["flutter_riverpod", "http"]);
    expect(manifest.actions[0]).toMatchObject({ name: "fetch", signature: "void fetch(WidgetRef ref)", file: "lib/features/home/application/home_actions.dart" });
  });

  it("keeps the body of a function nobody calls (shared file, with an info diagnostic) and stubs for undefined names", () => {
    let doc = ok(addFunction(createProject("F"), { name: "helper" }));
    doc = body(doc, "helper", "print('kept');");
    const out = generateDart(doc);
    expect(out.files.find((f) => f.path === "lib/shared/actions/shared_actions.dart")?.content).toContain("print('kept');");
    expect(out.diagnostics.some((d) => d.code === "codegen/function-unused" && d.severity === "info")).toBe(true);
    const stub = put(createProject("S"), btn("undefinedFn"));
    expect(file(stub, "lib/features/home/application/home_actions.dart")).toContain("void undefinedFn(WidgetRef ref) {\n  // TODO: implement undefinedFn\n}");
  });

  it("passes the event value and arguments after ref, typed in the signature", () => {
    let doc = ok(addVariable(createProject("F"), { name: "email", type: "string" }));
    const n = createWidgetNode("TextField") as WidgetNode;
    const field = { ...n, props: { ...(n as { props: object }).props, onChanged: { type: "call", name: "typed", args: [{ type: "variable", variableId: doc.state?.variables[0].id }, { type: "number", value: 2 }] } } } as WidgetNode;
    doc = put(doc, field);
    expect(file(doc, "lib/features/home/application/home_actions.dart")).toContain("void typed(WidgetRef ref, String value, String arg1, int arg2) {");
    expect(flat(file(doc, "lib/features/home/presentation/home_screen.dart"))).toContain("onChanged: (value) => typed(ref, value, ref.read(emailProvider), 2)");
  });
});

describe("declared signatures", () => {
  const declare = (doc: ProjectDocument, name: string, patch: Parameters<typeof updateFunction>[2]) => ok(updateFunction(doc, doc.functions?.find((f) => f.name === name)?.id ?? "", patch));
  const actions = (doc: ProjectDocument) => file(doc, "lib/features/home/application/home_actions.dart");
  const errors = (doc: ProjectDocument) => generateDart(doc).diagnostics.filter((d) => d.severity === "error").map((d) => d.code);

  it("exports declared parameter names, return type and a doc comment, even for a function nobody calls", () => {
    let doc = ok(addFunction(createProject("F"), { name: "score" }));
    doc = declare(doc, "score", { params: [{ name: "points", type: "int" }, { name: "label", type: "string" }], returns: "double", doc: "Computes a score.\nSecond line." });
    const out = file(doc, "lib/shared/actions/shared_actions.dart") || generateDart(doc).files.map((f) => f.content).join("\n");
    expect(flat(out)).toContain("/// Computes a score. /// Second line. double score(WidgetRef ref, int points, String label) {");
    expect(out).toContain("return 0.0;");
  });

  it("checks a call against the declaration: count and types (an int widens to double)", () => {
    let doc = ok(addFunction(createProject("F"), { name: "onSave" }));
    doc = declare(doc, "onSave", { params: [{ name: "amount", type: "double" }], returns: "void" });
    const call = (args: unknown[]) => put(doc, { ...(createWidgetNode("Button") as WidgetNode), props: { ...(createWidgetNode("Button") as { props: object }).props, onPressed: { type: "call", name: "onSave", args } } } as WidgetNode);
    const good = call([{ type: "number", value: 5 }]);
    expect(errors(good)).toEqual([]);
    expect(flat(actions(good))).toContain("void onSave(WidgetRef ref, double amount)");
    expect(errors(call([]))).toContain("codegen/call-arguments");
    expect(errors(call([{ type: "string", value: "x" }]))).toContain("codegen/call-arguments");
  });

  it("refuses bad parameter lists and goes back to inference with null", () => {
    const doc = ok(addFunction(createProject("F"), { name: "f" }));
    const id = doc.functions?.[0].id ?? "";
    for (const params of [[{ name: "ref", type: "int" }], [{ name: "a", type: "int" }, { name: "a", type: "bool" }], [{ name: "Bad", type: "int" }], [{ name: "class", type: "int" }]] as const) {
      expect(updateFunction(doc, id, { params: [...params] }).ok).toBe(false);
    }
    const declared = declare(doc, "f", { params: [], returns: "void" });
    expect(declared.functions?.[0]).toMatchObject({ params: [], returns: "void" });
    const inferred = declare(declared, "f", { params: null, returns: null });
    expect(inferred.functions?.[0].params).toBeUndefined();
  });
});
