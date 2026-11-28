import { describe, expect, it } from "vitest";
import { addScreen, addVariable, createComponentFromNode, insertNode, updateVariable } from "@/core/commands";
import { createProject, createWidgetNode, type ProjectDocument, type WidgetNode } from "@/core/document";
import { generateDart } from "./generate";

type Step = { ok: boolean; doc?: ProjectDocument; error?: unknown };
const ok = (r: unknown): ProjectDocument => {
  const s = r as Step;
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const node = (type: "Text" | "Button" | "TextField" | "Switch" | "Checkbox" | "Slider" | "RadioGroup", props: Record<string, unknown> = {}): WidgetNode => {
  const n = createWidgetNode(type) as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, ...props } } as WidgetNode;
};
const idOf = (d: ProjectDocument, name: string) => d.state?.variables.find((v) => v.name === name)?.id ?? "";
const build = (doc: ProjectDocument, nodes: WidgetNode[], screen = 0) => nodes.reduce((d, n) => ok(insertNode(d, { parentId: d.screens[screen].root.id, node: n })), doc);
const file = (doc: ProjectDocument, path: string, options = {}) => generateDart(doc, options).files.find((f) => f.path === path)?.content ?? "";
const flat = (s: string) => s.replace(/\s+/g, " ");

function loginProject(): ProjectDocument {
  let doc = createProject("Login");
  doc = ok(addVariable(doc, { name: "email", type: "string", initial: "" }));
  doc = ok(addVariable(doc, { name: "password", type: "string", initial: "" }));
  doc = ok(addVariable(doc, { name: "remember", type: "bool", initial: true }));
  doc = ok(addVariable(doc, { name: "volume", type: "double", initial: 0.4 }));
  doc = ok(addVariable(doc, { name: "plan", type: "int", initial: 1 }));
  return build(doc, [
    node("TextField", { labelText: "Email", valueVariable: idOf(doc, "email") }),
    node("TextField", { labelText: "Password", obscureText: true, valueVariable: idOf(doc, "password"), onSubmitted: { type: "call", name: "onSubmit" } }),
    node("Switch", { valueVariable: idOf(doc, "remember"), onChanged: { type: "call", name: "onRememberChanged" } }),
    node("Slider", { valueVariable: idOf(doc, "volume") }),
    node("RadioGroup", { options: ["Free", "Pro"], selected: 0, valueVariable: idOf(doc, "plan") }),
    node("Text", { text: "Hello {{state.email}}" }),
    node("Button", {
      label: "Login",
      onPressed: { type: "call", name: "onLogin", args: [{ type: "variable", variableId: idOf(doc, "email") }, { type: "variable", variableId: idOf(doc, "password") }, { type: "variable", variableId: idOf(doc, "remember") }] },
    }),
    node("Button", { label: "Reset", onPressed: { type: "set", variableId: idOf(doc, "plan"), value: 0 } }),
  ]);
}

describe("state codegen", () => {
  it("exports one Notifier + provider per variable in lib/shared/state/app_state.dart", () => {
    const state = file(loginProject(), "lib/shared/state/app_state.dart");
    expect(state).toContain("import 'package:flutter_riverpod/flutter_riverpod.dart';");
    expect(state).toContain("class EmailNotifier extends Notifier<String> {");
    expect(flat(state)).toContain("String build() => ''; void set(String value) => state = value; }");
    expect(state).toContain("final emailProvider = NotifierProvider<EmailNotifier, String>(EmailNotifier.new);");
    expect(state).toContain("bool build() => true;");
    expect(state).toContain("double build() => 0.4;");
    expect(state).toContain("int build() => 1;");
  });

  it("makes the screen a ConsumerWidget and wires bound widgets, variable arguments and set", () => {
    const out = generateDart(loginProject(), { project: true });
    expect(out.diagnostics).toEqual([]);
    const screen = flat(out.files.find((f) => f.path.includes("/presentation/"))?.content ?? "");
    expect(screen).toContain("import 'package:flutter_riverpod/flutter_riverpod.dart';");
    expect(screen).toContain("import '../../../shared/state/app_state.dart';");
    expect(screen).toContain("extends ConsumerWidget");
    expect(screen).toContain("Widget build(BuildContext context, WidgetRef ref)");
    expect(screen).toContain("SyncedText( value: ref.watch(emailProvider), builder: (controller) => TextFormField( controller: controller");
    expect(out.files.some((f) => f.path === "lib/shared/widgets/synced_text.dart")).toBe(true);
    expect(screen).toContain("onChanged: (value) { ref.read(emailProvider.notifier).set(value); }");
    expect(screen).toContain("onFieldSubmitted: (value) => onSubmit(ref, value)");
    expect(screen).toContain("value: ref.watch(rememberProvider)");
    expect(screen).toContain("onChanged: (value) { ref.read(rememberProvider.notifier).set(value); onRememberChanged(ref, value); }");
    expect(screen).toContain("value: ref.watch(volumeProvider).clamp(0, 1).toDouble()");
    expect(screen).toContain("groupValue: <String>['Free', 'Pro'].elementAtOrNull(ref.watch(planProvider))");
    expect(screen).toContain("if (value != null) ref.read(planProvider.notifier).set(<String>['Free', 'Pro'].indexOf(value));");
    expect(screen).toContain("Text('Hello ${ref.watch(emailProvider)}')");
    expect(screen).toContain("onPressed: () => onLogin(ref, ref.read(emailProvider), ref.read(passwordProvider), ref.read(rememberProvider))");
    expect(screen).toContain("onPressed: () => ref.read(planProvider.notifier).set(0)");
    const actions = file(loginProject(), "lib/features/home/application/home_actions.dart");
    expect(actions).toContain("void onLogin(WidgetRef ref, String arg1, String arg2, bool arg3) {");
  });

  it("wraps the app in ProviderScope and declares flutter_riverpod with the Dart 3.8 floor", () => {
    const out = generateDart(loginProject(), { project: true });
    const byPath = Object.fromEntries(out.files.map((f) => [f.path, f.content]));
    expect(byPath["lib/app.dart"]).toContain("return ProviderScope(");
    expect(byPath["lib/app.dart"]).toContain("import 'package:flutter_riverpod/flutter_riverpod.dart';");
    expect(byPath["lib/main.dart"]).toContain("runApp(const App())");
    expect(byPath["pubspec.yaml"]).toContain("flutter_riverpod: ^3.0.0");
    expect(byPath["pubspec.yaml"]).toContain('sdk: ">=3.8.0 <4.0.0"');
    expect(JSON.parse(byPath["flutter_ui_studio_manifest.json"]).dependencies.packages).toContain("flutter_riverpod");
  });

  it("keeps screens without state as StatelessWidget and adds no state file", () => {
    const doc = build(createProject("Plain"), [node("Text", { text: "Hi" })]);
    const out = generateDart(doc, { project: true });
    expect(out.files.some((f) => f.path === "lib/shared/state/app_state.dart")).toBe(false);
    expect(file(doc, "lib/features/home/presentation/home_screen.dart", { project: true })).toContain("extends StatelessWidget");
    expect(out.files.find((f) => f.path === "pubspec.yaml")?.content).not.toContain("riverpod");
  });

  it("uses the renamed provider name, and autoDispose for screen scope", () => {
    let doc = ok(addScreen(createProject("Scope"), { name: "Form" }));
    doc = ok(addVariable(doc, { name: "draft", type: "string", scope: { type: "screen", screenId: doc.screens[1].id } }));
    doc = build(doc, [node("TextField", { valueVariable: idOf(doc, "draft") })], 1);
    // A screen-scope variable lives in its own feature, not in the shared state file.
    expect(file(doc, "lib/features/form/application/form_state.dart")).toContain("NotifierProvider.autoDispose<DraftNotifier, String>(DraftNotifier.new)");
    expect(generateDart(doc).files.some((f) => f.path === "lib/shared/state/app_state.dart")).toBe(false);
    expect(file(doc, "lib/features/form/presentation/form_screen.dart")).toContain("import '../application/form_state.dart';");
    expect(file(doc, "lib/features/form/presentation/form_screen.dart")).toContain("ref.watch(draftProvider)");
    const renamed = ok(updateVariable(doc, idOf(doc, "draft"), { name: "title" }));
    expect(file(renamed, "lib/features/form/presentation/form_screen.dart")).toContain("ref.watch(titleProvider)");
    expect(file(renamed, "lib/features/form/application/form_state.dart")).toContain("final titleProvider");
  });

  it("clamps out-of-range initial values for sliders and radio groups, with a warning", () => {
    let doc = createProject("Range");
    doc = ok(addVariable(doc, { name: "level", type: "double", initial: 5 }));
    doc = ok(addVariable(doc, { name: "pick", type: "int", initial: 7 }));
    doc = build(doc, [node("Slider", { valueVariable: idOf(doc, "level") }), node("RadioGroup", { options: ["A", "B"], selected: 0, valueVariable: idOf(doc, "pick") })]);
    const out = generateDart(doc, { project: true });
    expect(out.diagnostics.filter((d) => d.code === "codegen/state-range")).toHaveLength(2);
    const screen = flat(out.files.find((f) => f.path.includes("/presentation/"))?.content ?? "");
    expect(screen).toContain(".clamp(0, 1).toDouble()");
    expect(screen).toContain(".elementAtOrNull(");
  });

  it("exports an unknown {{state.x}} as written, with a diagnostic and no state import", () => {
    const doc = build(createProject("Missing"), [node("Text", { text: "Hi {{state.nope}}" })]);
    const out = generateDart(doc, { project: true });
    expect(out.diagnostics.some((d) => d.code === "codegen/missing-variable")).toBe(true);
    const screen = out.files.find((f) => f.path.includes("/presentation/"))?.content ?? "";
    expect(screen).toContain("Text('Hi {{state.nope}}')");
    expect(screen).not.toContain("flutter_riverpod");
  });
});

describe("component-scope state", () => {
  function counter() {
    let doc = createProject("Comp");
    const col = createWidgetNode("Column") as WidgetNode;
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: col }));
    const text = node("Text", { text: "Taps: {{state.taps}}" });
    doc = ok(insertNode(doc, { parentId: col.id, node: text }));
    doc = ok(createComponentFromNode(doc, col.id, "Counter"));
    const component = doc.components[0];
    doc = ok(addVariable(doc, { name: "taps", type: "int", initial: 0, scope: { type: "component", componentId: component.id } }));
    const button = node("Button", { label: "Tap", onPressed: { type: "flow", steps: [{ type: "update", variableId: idOf(doc, "taps"), op: "increment" }] } });
    doc = ok(insertNode(doc, { parentId: component.root.id, node: button }));
    return doc;
  }

  it("exports a family provider with a scope, in the component's own state file", () => {
    const state = file(counter(), "lib/shared/state/counter_state.dart");
    expect(state).toContain("class TapsNotifier extends Notifier<int> {\n  TapsNotifier(this.scope);\n\n  final Object scope;");
    expect(state).toContain("final tapsProvider = NotifierProvider.autoDispose.family<TapsNotifier, int, Object>(TapsNotifier.new);");
    expect(generateDart(counter()).files.some((f) => f.path === "lib/shared/state/app_state.dart")).toBe(false);
  });

  it("makes the component a ConsumerStatefulWidget with one _scope per instance", () => {
    const src = file(counter(), "lib/shared/widgets/counter.dart");
    expect(src).toContain("class Counter extends ConsumerStatefulWidget {");
    expect(src).toContain("ConsumerState<Counter> createState() => _CounterState();");
    expect(src).toContain("class _CounterState extends ConsumerState<Counter> {");
    expect(src).toContain("final Object _scope = Object();");
    expect(src).toContain("Widget build(BuildContext context) {");
    expect(src).toContain("Text('Taps: ${ref.watch(tapsProvider(_scope))}')");
    expect(src).toContain("ref.read(tapsProvider(_scope).notifier).set(ref.read(tapsProvider(_scope)) + 1);");
    expect(src).toContain("import '../state/counter_state.dart';");
  });

  it("keeps a component without its own state stateless, and refuses the variable from screens in the export", () => {
    const doc = counter();
    const plain = ok(addVariable(createProject("P"), { name: "g", type: "string" }));
    expect(file(plain, "lib/shared/widgets/x.dart")).toBe("");
    // a screen using the component does not import its state file
    const screenSrc = file(ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: { id: "inst_1", type: "ComponentInstance", props: { componentId: doc.components[0].id, overrides: {} }, children: [] } as WidgetNode })), "lib/features/home/presentation/home_screen.dart");
    expect(screenSrc).not.toContain("counter_state.dart");
    expect(screenSrc).toContain("Counter()");
  });
});

describe("shared field variable warning", () => {
  const writer = (variableId: string) => ({ type: "flow", steps: [{ type: "update", variableId, op: "set", value: { type: "event" } }] });
  it("warns when two fields' change flows write the same variable, not when each has its own", () => {
    let doc = createProject("P");
    doc = ok(addVariable(doc, { name: "username", type: "string", initial: "" }));
    doc = ok(addVariable(doc, { name: "password", type: "string", initial: "" }));
    const shared = build(doc, [node("TextField", { onChanged: writer(idOf(doc, "password")) }), node("TextField", { onChanged: writer(idOf(doc, "password")) })]);
    const warned = generateDart(shared, { project: true }).diagnostics.filter((d) => d.code === "codegen/shared-field-variable");
    expect(warned).toHaveLength(1);
    expect(warned[0].message).toContain('"password"');
    const own = build(doc, [node("TextField", { onChanged: writer(idOf(doc, "username")) }), node("TextField", { onChanged: writer(idOf(doc, "password")) })]);
    expect(generateDart(own, { project: true }).diagnostics.filter((d) => d.code === "codegen/shared-field-variable")).toEqual([]);
  });
});

describe("screen-scoped variables stay alive", () => {
  it("does not add a dummy listener for a variable already watched by a widget", () => {
    let doc = createProject("P");
    const screenId = doc.screens[0].id;
    doc = ok(addVariable(doc, { name: "username", type: "string", initial: "", scope: { type: "screen", screenId } }));
    doc = build(doc, [node("TextField", { valueVariable: idOf(doc, "username") })]);
    const screen = flat(generateDart(doc, { project: true }).files.find((f) => f.path.includes("/presentation/"))?.content ?? "");
    expect(screen).toContain("ref.watch(usernameProvider)");
    expect(screen).not.toContain("ref.listen(usernameProvider");
  });

  it("listens to each screen variable in build, so a value written with ref.read is not dropped by autoDispose", () => {
    let doc = createProject("P");
    const screenId = doc.screens[0].id;
    doc = ok(addVariable(doc, { name: "username", type: "string", initial: "", scope: { type: "screen", screenId } }));
    doc = build(doc, [node("TextField", { onChanged: { type: "flow", steps: [{ type: "update", variableId: idOf(doc, "username"), op: "set", value: { type: "event" } }] } })]);
    const screen = flat(generateDart(doc, { project: true }).files.find((f) => f.path.includes("/presentation/"))?.content ?? "");
    expect(screen).toContain("ref.listen(usernameProvider, (previous, next) {});");
    expect(screen.indexOf("ref.listen(usernameProvider")).toBeLessThan(screen.indexOf("return Scaffold"));
  });
});
