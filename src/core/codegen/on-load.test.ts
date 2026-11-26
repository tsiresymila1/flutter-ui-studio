import { describe, expect, it } from "vitest";
import { addScreen, addVariable, insertNode, renameScreen, setNodeProp, setScaffoldPart, setScreenRoute } from "@/core/commands";
import { createProject, createWidgetNode, flowToSteps, validateInvariants, type FlowAction, type ProjectDocument, type Step, type WidgetNode } from "@/core/document";
import { stepsToFlow } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const flow = (steps: Step[]): FlowAction => stepsToFlow(steps);
const screenFile = (doc: ProjectDocument, name: string) => generateDart(doc).files.find((f) => f.path.endsWith(`${name}_screen.dart`))?.content ?? "";

const base = () => {
  let doc = createProject("Load");
  doc = ok(renameScreen(doc, doc.screens[0].id, "Home"));
  doc = ok(addVariable(doc, { name: "status", type: "string", initial: "idle" }));
  return doc;
};
const setStatus = (doc: ProjectDocument): Step => ({ type: "update", variableId: doc.state?.variables[0].id ?? "", op: "set", value: { type: "value", value: "loaded" } });

describe("screen on-load flow", () => {
  it("makes the screen stateful and runs the flow once after the first frame", () => {
    let doc = base();
    doc = ok(setScaffoldPart(doc, doc.screens[0].id, "onLoad", flow([setStatus(doc)])));
    const src = screenFile(doc, "home");
    expect(src).toContain("class HomeScreen extends ConsumerStatefulWidget {");
    expect(src).toContain("ConsumerState<HomeScreen> createState() => _HomeScreenState();");
    expect(src).toContain("class _HomeScreenState extends ConsumerState<HomeScreen> {");
    expect(src).toContain("WidgetsBinding.instance.addPostFrameCallback((_) {\n      if (mounted) _flow1(ref);");
    expect(src).toContain("void _flow1(WidgetRef ref) {\n    ref.read(statusProvider.notifier).set('loaded');");
    expect(src).toContain("Widget build(BuildContext context) {");
  });

  it("an async flow gets the context guards, and route parameters are read through widget", () => {
    let doc = base();
    doc = ok(addScreen(doc, { name: "Item" }));
    const item = doc.screens[1].id;
    doc = ok(setScreenRoute(doc, item, "/item/:id"));
    const text = createWidgetNode("Text") as WidgetNode;
    doc = ok(insertNode(doc, { parentId: doc.screens[1].root.id, node: text }));
    doc = ok(setNodeProp(doc, text.id, "text", "Item {{id}}"));
    doc = ok(setScaffoldPart(doc, item, "onLoad", flow([{ type: "wait", ms: 100 }, setStatus(doc)])));
    const src = screenFile(doc, "item");
    expect(src).toContain("Future<void> _flow1(BuildContext context, WidgetRef ref) async {");
    expect(src).toContain("if (mounted) _flow1(context, ref);");
    expect(src).toContain("final id = widget.id;");
    expect(src).toContain("Item $id");
  });

  it("does nothing for an empty flow, keeps other screens stateless, and survives a document round trip", () => {
    let doc = base();
    doc = ok(setScaffoldPart(doc, doc.screens[0].id, "onLoad", { type: "flow", nodes: [], edges: [], start: { x: 0, y: 0 } }));
    expect(screenFile(doc, "home")).not.toContain("initState");
    doc = ok(setScaffoldPart(doc, doc.screens[0].id, "onLoad", flow([setStatus(doc)])));
    expect(validateInvariants(doc)).toEqual([]);
    expect(flowToSteps(doc.screens[0].scaffold?.onLoad as FlowAction)).toHaveLength(1);
  });

  it("checks the flow like any other: the event value does not exist when a screen opens", () => {
    const doc = base();
    const bad = flow([{ type: "update", variableId: doc.state?.variables[0].id ?? "", op: "set", value: { type: "event" } }]);
    expect(setScaffoldPart(doc, doc.screens[0].id, "onLoad", bad)).toMatchObject({ ok: false });
  });
});
