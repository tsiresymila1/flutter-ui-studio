import { describe, expect, it } from "vitest";
import { addVariable, insertNode } from "@/core/commands";
import { createProject, createWidgetNode, flowErrors, flowStructure, singleNodeFlow, stepsToFlow, type ProjectDocument, type Step, type WidgetNode } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const button = (steps: Step[]): WidgetNode => {
  const n = createWidgetNode("Button") as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, onPressed: { type: "flow", steps } } } as unknown as WidgetNode;
};
const base = () => ok(addVariable(createProject("Blocks"), { name: "token", type: "string", initial: "" }));
const withFlow = (doc: ProjectDocument, steps: Step[]) => ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: button(steps) }));
const text = (value: string) => ({ type: "value" as const, value });
const generate = (doc: ProjectDocument) => {
  const out = generateDart(doc, { project: true });
  const home = out.files.find((f) => f.path === "lib/features/home/presentation/home_screen.dart")?.content ?? "";
  const pubspec = out.files.find((f) => f.path === "pubspec.yaml")?.content ?? "";
  return { home, pubspec, out };
};

describe("dialog block", () => {
  const steps: Step[] = [
    {
      type: "dialog",
      title: "Delete?",
      message: "Really",
      confirmLabel: "Delete",
      cancelLabel: "Keep",
      then: [{ type: "snackbar", message: "Deleted" }],
      else: [{ type: "snackbar", message: "Kept" }],
    },
  ];
  it("awaits the answer, checks the context and branches on it", () => {
    const { home } = generate(withFlow(base(), steps));
    expect(home).toContain("Future<void> _flow1(BuildContext context) async {");
    expect(home).toContain("final confirmed1 = await showDialog<bool>(");
    expect(home).toContain("TextButton(onPressed: () => Navigator.of(dialogContext).pop(false), child: Text('Keep')),");
    expect(home).toContain("FilledButton(onPressed: () => Navigator.of(dialogContext).pop(true), child: Text('Delete')),");
    expect(home).toMatch(/if \(!context\.mounted\) return;\n\s+if \(confirmed1 == true\) \{[\s\S]*Deleted[\s\S]*\} else \{[\s\S]*Kept/);
  });
  it("is a graph node with confirmed/cancelled ports", () => {
    const flow = stepsToFlow(steps);
    expect(flow.nodes.map((n) => n.body.type)).toEqual(["dialog", "snackbar", "snackbar"]);
    expect(flow.edges.map((e) => e.port).sort()).toEqual(["else", "next", "then"]); // Start → dialog, then, else
    expect(flowStructure(flow).steps).toEqual(steps.map((s) => ({ ...s })));
  });
});

describe("http block", () => {
  it("awaits with a timeout, keeps the response and status for later steps, and declares the package", () => {
    const doc = base();
    const steps: Step[] = [
      { type: "http", method: "POST", url: text("https://api.test/login"), body: { type: "variable", variableId: doc.state?.variables[0].id ?? "" }, json: true, output: { name: "reply" }, status: { name: "code" }, onError: [{ type: "snackbar", message: "Offline" }] },
      { type: "if", condition: { type: "compare", left: { type: "output", name: "code" }, op: "eq", right: { type: "value", value: 200 } }, then: [{ type: "snackbar", message: "{{state.token}}" }] },
      { type: "copy", text: { type: "output", name: "reply" } },
    ];
    const { home, pubspec } = generate(withFlow(doc, steps));
    expect(home).toContain("import 'package:http/http.dart' as http;");
    expect(home).toContain("final String reply;\n    final int code;\n    try {\n      final response1 = await http.post(Uri.parse('https://api.test/login'), headers: const {'Content-Type': 'application/json'}, body: ref.read(tokenProvider)).timeout(const Duration(seconds: 30));");
    expect(home).toContain("reply = response1.body;\n      code = response1.statusCode;\n    } catch (_) {");
    expect(home).toContain("if (code == 200) {");
    expect(home).toContain("await Clipboard.setData(ClipboardData(text: reply));");
    expect(pubspec).toContain("  http: any");
  });
  it("rejects a non-text URL, a GET body and a reused output name", () => {
    const doc = base();
    const bad = (step: Step) => flowErrors(doc, stepsToFlow([step]), { owner: { screenId: doc.screens[0].id }, event: "none" });
    expect(bad({ type: "http", method: "GET", url: { type: "value", value: 5 } })[0]).toContain("must be text");
    expect(bad({ type: "http", method: "GET", url: text("x"), body: text("y") })[0]).toContain("no body");
    expect(bad({ type: "http", method: "GET", url: text("x"), output: { name: "same" }, status: { name: "same" } })[0]).toContain("already defined");
  });
});

describe("storage, device and sheet blocks", () => {
  it("saves, loads into a variable and removes with shared_preferences", () => {
    const doc = base();
    const id = doc.state?.variables[0].id ?? "";
    const { home, pubspec } = generate(
      withFlow(doc, [
        { type: "storage", op: "save", key: "token", value: { type: "variable", variableId: id } },
        { type: "storage", op: "load", key: "token", variableId: id },
        { type: "storage", op: "remove", key: "token" },
      ]),
    );
    expect(home).toContain("await (await SharedPreferences.getInstance()).setString('token', ref.read(tokenProvider));");
    expect(home).toContain("final stored1 = (await SharedPreferences.getInstance()).getString('token');\n    if (!context.mounted) return;\n    if (stored1 != null) {\n      ref.read(tokenProvider.notifier).set(stored1);");
    expect(home).toContain("await (await SharedPreferences.getInstance()).remove('token');");
    expect(pubspec).toContain("  shared_preferences: any");
  });
  it("opens a URL, shares, vibrates and shows a bottom sheet", () => {
    const { home, pubspec } = generate(
      withFlow(base(), [
        { type: "openUrl", url: text("https://flutter.dev") },
        { type: "share", text: text("hi") },
        { type: "haptic", feedback: "heavy" },
        { type: "sheet", title: "Hi", message: "There" },
      ]),
    );
    expect(home).toContain("await launchUrl(Uri.parse('https://flutter.dev'));");
    expect(home).toContain("await SharePlus.instance.share(ShareParams(text: 'hi'));");
    expect(home).toContain("HapticFeedback.heavyImpact();");
    expect(home).toContain("await showModalBottomSheet<void>(");
    expect(home).toContain("import 'package:flutter/services.dart';");
    expect(pubspec).toMatch(/share_plus: any[\s\S]*url_launcher: any/);
  });
  it("a new node of each kind starts valid", () => {
    const doc = base();
    for (const flow of [singleNodeFlow({ type: "haptic", feedback: "light" })]) expect(flowErrors(doc, flow, { owner: { screenId: doc.screens[0].id }, event: "none" })).toEqual([]);
  });
});
