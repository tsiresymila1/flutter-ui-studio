import { describe, expect, it } from "vitest";
import { addScreen, addVariable, insertNode } from "@/core/commands";
import { addNode, createProject, createWidgetNode, flowErrors, stepsToFlow, type ProjectDocument, type Step, type WidgetNode } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const node = (type: "Button" | "TextField" | "Switch" | "ListView" | "Text", props: Record<string, unknown> = {}, children: WidgetNode[] = []): WidgetNode => {
  const n = createWidgetNode(type) as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, ...props }, children } as WidgetNode;
};
const flow = (...steps: Step[]) => ({ type: "flow" as const, steps });
const btn = (...steps: Step[]) => node("Button", { onPressed: flow(...steps) });
const put = (doc: ProjectDocument, n: WidgetNode, screen = 0) => ok(insertNode(doc, { parentId: doc.screens[screen].root.id, node: n }));
const idOf = (d: ProjectDocument, name: string) => d.state?.variables.find((v) => v.name === name)?.id ?? "";
const home = (doc: ProjectDocument) => generateDart(doc).files.find((f) => f.path === "lib/features/home/presentation/home_screen.dart")?.content ?? "";
const vars = () => {
  let doc = ok(addVariable(createProject("Fl"), { name: "status", type: "string", initial: "idle" }));
  doc = ok(addVariable(doc, { name: "count", type: "int", initial: 0 }));
  doc = ok(addVariable(doc, { name: "ratio", type: "double", initial: 0 }));
  doc = ok(addVariable(doc, { name: "agree", type: "bool", initial: false }));
  return doc;
};
const set = (d: ProjectDocument, name: string, value: unknown): Step => ({ type: "update", variableId: idOf(d, name), op: "set", value: value as never });

describe("flow codegen", () => {
  it("exports a synchronous flow as a private method with only the parameters it uses", () => {
    let doc = vars();
    doc = put(doc, btn(set(doc, "status", { type: "value", value: "go" }), { type: "update", variableId: idOf(doc, "count"), op: "increment" }, { type: "update", variableId: idOf(doc, "agree"), op: "toggle" }, { type: "update", variableId: idOf(doc, "count"), op: "reset" }));
    const src = home(doc);
    expect(src).toContain("onPressed: () => _flow1(ref),");
    expect(src).toContain("  void _flow1(WidgetRef ref) {\n    ref.read(statusProvider.notifier).set('go');");
    expect(src).toContain("ref.read(countProvider.notifier).set(ref.read(countProvider) + 1);");
    expect(src).toContain("ref.read(agreeProvider.notifier).set(!ref.read(agreeProvider));");
    expect(src).toContain("ref.read(countProvider.notifier).set(0);");
    expect(src).toContain("extends ConsumerWidget");
    expect(src).not.toContain("async");
  });

  it("passes the event value (null-safe) to set and to conditions", () => {
    let doc = vars();
    doc = put(doc, node("TextField", { onChanged: flow(set(doc, "status", { type: "event" })) }));
    doc = put(doc, node("Switch", { onChanged: flow({ type: "if", condition: { type: "compare", left: { type: "event" }, op: "eq", right: { type: "value", value: true } }, then: [set(doc, "agree", { type: "event" })] }) }));
    const src = home(doc);
    expect(src).toContain("onChanged: (value) => _flow1(ref, value),");
    expect(src).toContain("void _flow1(WidgetRef ref, String value) {\n    ref.read(statusProvider.notifier).set(value);");
    expect(src).toContain("void _flow2(WidgetRef ref, bool? value) {\n    if ((value ?? false) == true) {\n      ref.read(agreeProvider.notifier).set((value ?? false));");
  });

  it("converts an int operand written to a double variable", () => {
    let doc = vars();
    doc = put(doc, btn(set(doc, "ratio", { type: "variable", variableId: idOf(doc, "count") }), set(doc, "ratio", { type: "value", value: 2 })));
    const src = home(doc);
    expect(src).toContain("set(ref.read(countProvider).toDouble());");
    expect(src).toContain("ratioProvider.notifier).set(2.0);");
  });

  it("awaits calls with outputs, an error branch, guards context after awaits and returns on terminate", () => {
    let doc = ok(addScreen(vars(), { name: "Welcome" }));
    const out = (name: string) => ({ type: "output" as const, name });
    doc = put(
      doc,
      btn(
        { type: "call", name: "load", args: [{ type: "variable", variableId: idOf(doc, "status") }, { type: "value", value: 2 }], output: { name: "total", type: "int" }, await: true, onError: [{ type: "snackbar", message: "Failed {{state.status}}" }] },
        { type: "if", condition: { type: "compare", left: out("total"), op: "gt", right: { type: "value", value: 1 } }, then: [{ type: "navigate", screenId: doc.screens[1].id, mode: "push" }], else: [{ type: "back" }, { type: "terminate" }] },
        { type: "wait", ms: 250 },
        set(doc, "count", { type: "output", name: "total" }),
      ),
    );
    const src = home(doc);
    expect(src).toContain("Future<void> _flow1(BuildContext context, WidgetRef ref) async {");
    expect(src).toContain("final int total;\n    try {\n      total = await load(ref, ref.read(statusProvider), 2);\n    } catch (_) {");
    expect(src).toContain("      if (!context.mounted) return;\n      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Failed ${ref.read(statusProvider)}')));\n      return;\n    }");
    expect(src).toContain("    if (!context.mounted) return;\n    if (total > 1) {\n      context.push('/welcome');\n    } else {\n      context.pop();\n      return;\n    }");
    expect(src).toContain("await Future<void>.delayed(const Duration(milliseconds: 250));\n    if (!context.mounted) return;\n    ref.read(countProvider.notifier).set(total);");
    // Redundant guards are not repeated inside branches.
    expect(src.match(/if \(!context\.mounted\) return;/g)).toHaveLength(3);
  });

  it("omits an unused output variable but keeps the awaited call", () => {
    let doc = vars();
    doc = put(doc, btn({ type: "call", name: "ping", output: { name: "unused", type: "bool" }, await: true }));
    expect(home(doc)).toContain("    await ping(ref);");
    expect(home(doc)).not.toContain("unused");
  });

  it("gives the function the return type of its call sites: Future<T>, T, Future<void>, with typed stubs", () => {
    let doc = vars();
    doc = put(doc, btn({ type: "call", name: "fetchName", output: { name: "name", type: "string" }, await: true }, set(doc, "status", { type: "output", name: "name" })));
    doc = put(doc, btn({ type: "call", name: "computeTotal", args: [{ type: "value", value: 1.5 }], output: { name: "t", type: "double" } }, set(doc, "ratio", { type: "output", name: "t" })));
    doc = put(doc, btn({ type: "call", name: "waitAll", await: true }));
    const files = generateDart(doc).files;
    const actions = files.find((f) => f.path === "lib/features/home/application/home_actions.dart")?.content ?? "";
    expect(actions).toContain("Future<String> fetchName(WidgetRef ref) async {\n  // TODO: implement fetchName\n  return '';\n}");
    expect(actions).toContain("double computeTotal(WidgetRef ref, double arg1) {\n  // TODO: implement computeTotal\n  return 0.0;\n}");
    expect(actions).toContain("Future<void> waitAll(WidgetRef ref) async {");
    const manifest = JSON.parse(files.find((f) => f.path === "flutter_ui_studio_manifest.json")?.content ?? "{}");
    expect(manifest.actions.map((a: { signature: string }) => a.signature)).toContain("Future<String> fetchName(WidgetRef ref)");
  });

  it("flags one function used with two different return types", () => {
    let doc = vars();
    doc = put(doc, btn({ type: "call", name: "same", output: { name: "a", type: "int" }, await: true }));
    doc = put(doc, btn({ type: "call", name: "same" }));
    expect(generateDart(doc).diagnostics.some((d) => d.code === "codegen/action-signature")).toBe(true);
  });

  it("diagnoses an event value where the widget has none, instead of breaking the Dart", () => {
    const base = vars();
    const doc = structuredClone(base);
    doc.screens[0].root.children.push(node("Button", { onPressed: flow(set(base, "status", { type: "event" })) })); // bypasses the command checks, like an import
    const out = generateDart(doc);
    expect(out.diagnostics.some((d) => d.severity === "error")).toBe(true);
    expect(out.diagnostics.map((d) => d.message).join("\n")).toMatch(/no value to use|event value/);
  });

  it("uses an inline closure inside list item templates, where row data lives", () => {
    let doc = vars();
    const list = node("ListView", { data: { fields: ["name"], rows: [["a"], ["b"]] } }, [node("Button", { label: "{{name}}", onPressed: flow({ type: "snackbar", message: "Picked {{name}}" }) })]);
    doc = put(doc, list);
    const src = home(doc);
    expect(src).toContain("onPressed: () => (() {");
    expect(src).toContain("Picked ${_rows1[index]['name']}");
    expect(src).not.toContain("_flow1");
  });

  it("keeps flows in scaffold actions and component instances working", () => {
    let doc = vars();
    doc = ok({ ok: true, doc: { ...doc, screens: [{ ...doc.screens[0], scaffold: { fab: { icon: "add", location: "endFloat", onPressed: flow(set(doc, "status", { type: "value", value: "fab" })) } } }] } });
    expect(home(doc)).toContain("onPressed: () => _flow1(ref)");
    expect(home(doc)).toContain("ref.read(statusProvider.notifier).set('fab');");
  });
});

describe("named flows", () => {
  it("name the generated method after the flow, keep it unique, and fall back to _flowN", () => {
    let doc = vars();
    const named = (name: string | undefined, message: string) => ({ ...stepsToFlow([{ type: "snackbar", message }]), ...(name ? { name } : {}) });
    doc = put(doc, node("Button", { onPressed: named("Login user", "a") }));
    doc = put(doc, node("Button", { onPressed: named("Login user", "b") }));
    doc = put(doc, node("Button", { onPressed: named(undefined, "c") }));
    doc = put(doc, node("Button", { onPressed: named("class", "d") }));
    const src = home(doc);
    expect(src).toContain("onPressed: () => _loginUser(context),");
    expect(src).toContain("onPressed: () => _loginUser2(context),");
    expect(src).toContain("void _loginUser(BuildContext context) {");
    expect(src).toContain("void _loginUser2(BuildContext context) {");
    expect(src).toMatch(/_flow3\(context\)/);
    expect(src).toContain("void _classValue(BuildContext context) {");
  });
});

describe("loops and graph flows", () => {
  it("exports repeat as a bounded for loop and while with an iteration cap, nested counters stay distinct", () => {
    let doc = vars();
    doc = put(
      doc,
      btn(
        { type: "repeat", count: { type: "value", value: 3 }, body: [{ type: "update", variableId: idOf(doc, "count"), op: "increment" }, { type: "repeat", count: { type: "variable", variableId: idOf(doc, "count") }, body: [{ type: "snackbar", message: "hi" }] }] },
        { type: "while", condition: { type: "compare", left: { type: "variable", variableId: idOf(doc, "count") }, op: "lt", right: { type: "value", value: 10 } }, body: [{ type: "update", variableId: idOf(doc, "count"), op: "increment" }] },
      ),
    );
    const src = home(doc);
    expect(src).toContain("for (var i = 0; i < 3.clamp(0, 1000); i++) {");
    expect(src).toContain("for (var i2 = 0; i2 < ref.read(countProvider).clamp(0, 1000); i2++) {");
    expect(src).toContain("var n = 0;\n    while (ref.read(countProvider) < 10 && n++ < 1000) {");
  });

  it("awaits inside a loop body: the context check starts the body and the loop makes the flow async", () => {
    let doc = vars();
    doc = put(doc, btn({ type: "repeat", count: { type: "value", value: 2 }, body: [{ type: "call", name: "tick", await: true }, { type: "update", variableId: idOf(doc, "count"), op: "increment" }] }));
    const src = home(doc);
    expect(src).toContain("Future<void> _flow1(BuildContext context, WidgetRef ref) async {");
    expect(src).toContain("for (var i = 0;");
    expect(src).toMatch(/if \(!context\.mounted\) return;\n\s+await tick\(ref\);\n\s+if \(!context\.mounted\) return;/);
  });

  it("exports a flow stored as a graph the same way, and reports unconnected nodes without exporting them", () => {
    let doc = vars();
    const stored = stepsToFlow([{ type: "snackbar", message: "from graph" }]);
    const orphan = addNode(stored, { type: "back" }, { x: 400, y: 400 });
    doc = put(doc, node("Button", { onPressed: orphan.flow }));
    const out = generateDart(doc);
    const src = out.files.find((f) => f.path === "lib/features/home/presentation/home_screen.dart")?.content ?? "";
    expect(src).toContain("from graph");
    expect(src).not.toContain("context.pop()");
    expect(out.diagnostics.some((d) => d.code === "codegen/flow-orphans" && d.severity === "info")).toBe(true);
  });
});

describe("flow control nodes", () => {
  const cond = (text: string) => ({ type: "compare", left: { type: "value", value: text }, op: "eq", right: { type: "value", value: text } }) as const;
  const withLists = () => {
    let doc = vars();
    doc = ok(addVariable(doc, { name: "rows", type: "json", initial: "[]" }));
    doc = ok(addVariable(doc, { name: "item", type: "json", initial: "null" }));
    doc = ok(addVariable(doc, { name: "idx", type: "int", initial: 0 }));
    return doc;
  };

  it("exports if / else if / else as real Dart clauses", () => {
    let doc = vars();
    doc = put(doc, btn({
      type: "if", condition: cond("first"),
      then: [{ type: "snackbar", message: "one" }],
      else: [{ type: "elseIf", condition: cond("second"), then: [{ type: "snackbar", message: "two" }], else: [{ type: "snackbar", message: "three" }] }],
    }));
    const src = home(doc);
    expect(src).toContain("if ('first' == 'first') {");
    expect(src).toContain("} else if ('second' == 'second') {");
    expect(src).toContain("} else {");
    expect(src.match(/else if/g)).toHaveLength(1);
    expect(generateDart(doc).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("exports a standalone else-if as a plain if", () => {
    let doc = vars();
    doc = put(doc, btn({ type: "elseIf", condition: cond("only"), then: [{ type: "snackbar", message: "ok" }] }));
    const src = home(doc);
    expect(src).toContain("if ('only' == 'only') {");
    expect(src).not.toContain("else if");
  });

  it("iterates a JSON list into an item variable with an index", () => {
    let doc = withLists();
    doc = put(doc, btn({
      type: "forEach", listVariableId: idOf(doc, "rows"), itemVariableId: idOf(doc, "item"), indexVariableId: idOf(doc, "idx"), max: 5,
      body: [{ type: "snackbar", message: "{{state.status}}" }],
    }));
    const src = home(doc);
    expect(src).toContain("final items1 = (ref.read(rowsProvider) as List?) ?? const <Object?>[];");
    expect(src).toContain("for (var i1 = 0; i1 < items1.length.clamp(0, 5); i1++) {");
    expect(src).toContain("ref.read(itemProvider.notifier).set(items1[i1]);");
    expect(src).toContain("ref.read(idxProvider.notifier).set(i1);");
    expect(generateDart(doc).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("exports bulk updates and a debug log", () => {
    let doc = vars();
    doc = put(doc, btn(
      { type: "setMany", changes: [{ variableId: idOf(doc, "status"), op: "set", value: { type: "value", value: "ok" } }, { variableId: idOf(doc, "count"), op: "increment" }] },
      { type: "log", message: { type: "value", value: "hello" } },
    ));
    const src = home(doc);
    expect(src).toContain("ref.read(statusProvider.notifier).set('ok');");
    expect(src).toContain("ref.read(countProvider.notifier).set(ref.read(countProvider) + 1);");
    expect(src).toContain("import 'package:flutter/foundation.dart';");
    expect(src).toContain("debugPrint('hello');");
    expect(generateDart(doc).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("validates loops, bulk writes and logs", () => {
    const doc = withLists();
    const rows = idOf(doc, "rows"), item = idOf(doc, "item"), status = idOf(doc, "status"), count = idOf(doc, "count");
    const err = (step: Step) => flowErrors(doc, flow(step), { owner: { screenId: doc.screens[0].id }, event: "none" });
    expect(err({ type: "forEach", listVariableId: rows, itemVariableId: item, body: [] })).toEqual([]);
    expect(err({ type: "forEach", listVariableId: rows, itemVariableId: rows, body: [] })[0]).toContain("different JSON variable");
    expect(err({ type: "forEach", listVariableId: status, itemVariableId: item, body: [] })[0]).toContain("not a JSON variable");
    expect(err({ type: "forEach", listVariableId: rows, itemVariableId: item, indexVariableId: status, body: [] })[0]).toContain("whole-number variable");
    expect(err({ type: "setMany", changes: [{ variableId: status, op: "set", value: { type: "value", value: 5 } }] })[0]).toContain("cannot set string");
    expect(err({ type: "setMany", changes: [{ variableId: count, op: "set" }] })[0]).toContain("needs a value");
    expect(err({ type: "log", message: { type: "value", value: "hi" } })).toEqual([]);
  });
});
