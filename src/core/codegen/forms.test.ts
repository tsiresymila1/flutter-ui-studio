import { describe, expect, it } from "vitest";
import { addVariable, insertNode, setNodeProp } from "@/core/commands";
import { createProject, createWidgetNode, flowErrors, stepsToFlow, type ProjectDocument, type Step, type WidgetNode } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const gen = (doc: ProjectDocument) => {
  const out = generateDart(doc, { project: true });
  const f = (p: string) => out.files.find((x) => x.path === p)?.content ?? "";
  return { out, home: f("lib/features/home/presentation/home_screen.dart"), synced: f("lib/shared/widgets/synced_text.dart") };
};

const form = (bound: boolean) => {
  let doc = createProject("Forms");
  doc = ok(addVariable(doc, { name: "email", type: "string", initial: "" }));
  const field = createWidgetNode("TextField") as WidgetNode;
  doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: field }));
  doc = ok(setNodeProp(doc, field.id, "validation", { required: true, minLength: 5, email: true, message: "Bad email" }));
  if (bound) doc = ok(setNodeProp(doc, field.id, "valueVariable", doc.state?.variables[0].id));
  const steps: Step[] = [{ type: "validateForm", then: [{ type: "snackbar", message: "ok" }], else: [{ type: "snackbar", message: "fix it" }] }];
  const btn = createWidgetNode("Button") as WidgetNode;
  doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: btn }));
  doc = ok(setNodeProp(doc, btn.id, "onPressed", stepsToFlow(steps)));
  return doc;
};

describe("form validation", () => {
  it("exports validators, a Form key and a stateful screen", () => {
    const { home } = gen(form(false));
    expect(home).toContain("class HomeScreen extends StatefulWidget {");
    expect(home).toContain("class _HomeScreenState extends State<HomeScreen> {");
    expect(home).toContain("final GlobalKey<FormState> _formKey = GlobalKey<FormState>();");
    expect(home).toMatch(/Form\(\s*key: _formKey,\s*child:/);
    expect(home).toContain("TextFormField(");
    expect(home).toContain("autovalidateMode: AutovalidateMode.onUserInteraction");
    expect(home).toContain("if (text.isEmpty) return 'Bad email';");
    expect(home).toContain("text.length < 5");
    expect(home).toContain("if (_formKey.currentState?.validate() ?? false) {");
    expect(home).toContain("} else {");
  });

  it("a bound field uses SyncedText so flows can set or clear its text", () => {
    const { home, synced } = gen(form(true));
    expect(home).toContain("SyncedText(");
    expect(home).toContain("controller: controller");
    expect(home).toContain("import '../../../shared/widgets/synced_text.dart';");
    expect(home).toContain("class HomeScreen extends ConsumerStatefulWidget {");
    expect(synced).toContain("class SyncedText extends StatefulWidget");
  });

  it("is checked as a flow step, and only on a screen", () => {
    const doc = form(false);
    const flow = stepsToFlow([{ type: "validateForm", then: [] }]);
    expect(flowErrors(doc, flow, { owner: { screenId: doc.screens[0].id }, event: "none" })).toEqual([]);
    expect(flowErrors(doc, flow, { owner: { componentId: "cmp_x" }, event: "none" })[0]).toContain("screen");
  });

  it("a plain field with no rules stays a TextField, with no form", () => {
    let doc = createProject("Plain");
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: createWidgetNode("TextField") as WidgetNode }));
    const { home } = gen(doc);
    expect(home).toContain("TextField(");
    expect(home).not.toContain("Form(");
    expect(home).toContain("class HomeScreen extends StatelessWidget");
  });
});

describe("text field styles", () => {
  it("exports the typed text, label and hint styles and keeps token references", () => {
    let doc = createProject("Styles");
    const field = createWidgetNode("TextField") as WidgetNode;
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: field }));
    doc = ok(setNodeProp(doc, field.id, "textStyle", { fontSize: 18, fontWeight: 600, color: { hex: "#112233" } }));
    doc = ok(setNodeProp(doc, field.id, "labelStyle", { fontSize: 13, fontStyle: "italic" }));
    doc = ok(setNodeProp(doc, field.id, "hintStyle", { color: { hex: "#99AABB" } }));
    const { home } = gen(doc);
    expect(home).toMatch(/style: TextStyle\(\s*fontSize: 18,\s*fontWeight: FontWeight\.w600,\s*color: Color\(0xFF112233\)/);
    expect(home).toMatch(/labelStyle: TextStyle\(\s*fontSize: 13,\s*fontStyle: FontStyle\.italic/);
    expect(home).toMatch(/hintStyle: TextStyle\(\s*color: Color\(0xFF99AABB\)/);
  });
});
