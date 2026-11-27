import { describe, expect, it } from "vitest";
import { addVariable, renameScreen, setScaffoldPart, setScreenBody } from "@/core/commands";
import { createProject, flowToSteps, parseProject, stepsToFlow, validateInvariants, type FlowAction, type ProjectDocument, type Step } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const flow = (steps: Step[]): FlowAction => stepsToFlow(steps);
const gen = (doc: ProjectDocument) => generateDart(doc);
const home = (doc: ProjectDocument) => gen(doc).files.find((f) => f.path.endsWith("home_screen.dart"))?.content ?? "";

const base = () => {
  let doc = createProject("Events");
  doc = ok(renameScreen(doc, doc.screens[0].id, "Home"));
  doc = ok(addVariable(doc, { name: "status", type: "string", initial: "idle" }));
  return doc;
};
const setStatus = (doc: ProjectDocument, value = "x"): Step => ({ type: "update", variableId: doc.state?.variables[0].id ?? "", op: "set", value: { type: "value", value } });

describe("screen lifecycle events", () => {
  it("onResume / onPause add the observer, run each once per trip to the background, and clean up in dispose", () => {
    let doc = base();
    const id = doc.screens[0].id;
    doc = ok(setScaffoldPart(doc, id, "onResume", flow([setStatus(doc, "back")])));
    doc = ok(setScaffoldPart(doc, id, "onPause", flow([setStatus(doc, "away")])));
    const src = home(doc);
    expect(src).toContain("class HomeScreen extends ConsumerStatefulWidget {");
    expect(src).toContain("class _HomeScreenState extends ConsumerState<HomeScreen> with WidgetsBindingObserver {");
    expect(src).toContain("WidgetsBinding.instance.addObserver(this);");
    expect(src).toContain("void didChangeAppLifecycleState(AppLifecycleState state) {");
    expect(src).toContain("state == AppLifecycleState.resumed");
    expect(src).toContain("state == AppLifecycleState.paused || state == AppLifecycleState.inactive");
    expect(src).toContain("WidgetsBinding.instance.removeObserver(this);");
    expect(src).toContain("super.dispose();");
  });

  it("onDispose runs inside dispose() with ref only", () => {
    let doc = base();
    doc = ok(setScaffoldPart(doc, doc.screens[0].id, "onDispose", flow([setStatus(doc, "bye")])));
    const src = home(doc);
    expect(src).toContain("void dispose() {");
    expect(src).toContain("    _flow1(ref);\n    super.dispose();");
    expect(src).not.toContain("WidgetsBindingObserver");
  });

  it("onDispose rejects steps that need a BuildContext or waiting", () => {
    const doc = base();
    const id = doc.screens[0].id;
    for (const step of [{ type: "back" }, { type: "snackbar", message: "bye" }, { type: "wait", ms: 10 }] as Step[]) {
      expect(setScaffoldPart(doc, id, "onDispose", flow([step]))).toMatchObject({ ok: false });
    }
  });

  it("onRefresh wraps a scrolling body in a RefreshIndicator", () => {
    let doc = base();
    const id = doc.screens[0].id;
    doc = ok(setScreenBody(doc, id, "listView"));
    doc = ok(setScaffoldPart(doc, id, "onRefresh", flow([setStatus(doc, "fresh")])));
    const src = home(doc);
    expect(src).toContain("RefreshIndicator(");
    expect(src).toContain("onRefresh: () async => _flow1(ref)");
    expect(src).toContain("class HomeScreen extends ConsumerStatefulWidget {");
    expect(gen(doc).diagnostics.some((d) => d.code === "codegen/refresh-not-scrollable")).toBe(false);
  });

  it("onRefresh awaits an async flow, and warns when the body does not scroll", () => {
    let doc = base();
    const id = doc.screens[0].id;
    doc = ok(setScaffoldPart(doc, id, "onRefresh", flow([{ type: "wait", ms: 100 }, setStatus(doc)])));
    expect(home(doc)).toContain("onRefresh: () => _flow1(context, ref)");
    expect(gen(doc).diagnostics.some((d) => d.code === "codegen/refresh-not-scrollable")).toBe(true);
  });

  it("an empty flow exports nothing, and the document round trips through the parser", () => {
    let doc = base();
    const id = doc.screens[0].id;
    for (const part of ["onDispose", "onResume", "onPause", "onRefresh"] as const) {
      doc = ok(setScaffoldPart(doc, id, part, { type: "flow", nodes: [], edges: [], start: { x: 0, y: 0 } }));
    }
    const src = home(doc);
    expect(src).not.toContain("dispose");
    expect(src).not.toContain("RefreshIndicator");
    expect(src).toContain("class HomeScreen extends StatelessWidget");
    doc = ok(setScaffoldPart(doc, id, "onPause", flow([setStatus(doc)])));
    expect(validateInvariants(doc)).toEqual([]);
    expect(parseProject(JSON.parse(JSON.stringify(doc)))).toMatchObject({ ok: true });
    expect(flowToSteps(doc.screens[0].scaffold?.onPause as FlowAction)).toHaveLength(1);
  });
});
