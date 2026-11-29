import { describe, expect, it } from "vitest";
import { addConnection, addEndpoint, addVariable, insertNode } from "@/core/commands";
import { createProject, createWidgetNode, flowErrors, stepsToFlow, type ProjectDocument, type Step, type WidgetNode } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const screen = (doc: ProjectDocument) => generateDart(doc, { project: true }).files.find((f) => f.path.includes("/presentation/"))?.content ?? "";

function base(): { doc: ProjectDocument; status: string; data: string; error: string } {
  let doc = createProject("Async");
  doc = ok(addVariable(doc, { name: "phase", type: "string", initial: "data" }));
  doc = ok(addVariable(doc, { name: "items", type: "json", initial: "[]" }));
  doc = ok(addVariable(doc, { name: "problem", type: "string", initial: "" }));
  const [status, data, error] = (doc.state?.variables ?? []).map((v) => v.id);
  return { doc, status, data, error };
}

const addConnectionLocal = (doc: ProjectDocument): ProjectDocument => {
  let next = ok(addConnection(doc, { name: "socket", baseUrl: "wss://api.test", kind: "websocket" }));
  const cid = next.connections?.[0].id ?? "";
  next = ok(addEndpoint(next, cid, { name: "ticks", method: "GET", path: "/ticks", inputs: [] }));
  return next;
};

describe("async state", () => {
  it("exports the three async phases as state writes", () => {
    const { doc: startDoc, status, data, error } = base();
    const steps: Step[] = [
      { type: "setAsync", op: "start", statusVariableId: status, dataVariableId: data, errorVariableId: error },
      { type: "setAsync", op: "success", statusVariableId: status, dataVariableId: data, data: { type: "value", value: '[{"id":1}]' } },
      { type: "setAsync", op: "failure", statusVariableId: status, errorVariableId: error, message: { type: "value", value: "offline" } },
    ];
    const n = createWidgetNode("Button") as WidgetNode;
    const doc = ok(insertNode(startDoc, { parentId: startDoc.screens[0].root.id, node: { ...n, props: { ...(n as { props: object }).props, onPressed: { type: "flow", steps } } } as unknown as WidgetNode }));
    const code = screen(doc);
    expect(code).toContain("ref.read(phaseProvider.notifier).set('loading')");
    expect(code).toContain("ref.read(phaseProvider.notifier).set('data')");
    expect(code).toContain("ref.read(itemsProvider.notifier).set(jsonDecode('[{\"id\":1}]'))");
    expect(code).toContain("ref.read(problemProvider.notifier).set('offline')");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("exports an AsyncBuilder with a loading spinner, error text and the data child", () => {
    const { doc: startDoc, status, data } = base();
    const builder = createWidgetNode("AsyncBuilder") as WidgetNode;
    const withVars = { ...builder, props: { ...(builder as { props: object }).props, statusVariableId: status, dataVariableId: data, loadingText: "Please wait", errorText: "Failed" } } as WidgetNode;
    const child = createWidgetNode("Text") as WidgetNode;
    let doc = ok(insertNode(startDoc, { parentId: startDoc.screens[0].root.id, node: withVars }));
    doc = ok(insertNode(doc, { parentId: withVars.id, node: { ...child, props: { ...(child as { props: object }).props, text: "Loaded" } } as WidgetNode }));
    const code = screen(doc);
    expect(code).toContain("ref.watch(phaseProvider) == 'loading'");
    expect(code).toContain("CircularProgressIndicator()");
    expect(code).toContain("Text('Please wait')");
    expect(code).toContain("Text('Failed')");
    expect(code).toContain("Text('Loaded')");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("exports stream listen/stop blocks with a shared subscription helper", () => {
    let doc = createProject("Stream");
    doc = ok(addVariable(doc, { name: "event", type: "string", initial: "" }));
    doc = addConnectionLocal(doc);
    const cid = doc.connections?.[0].id ?? "";
    const eid = doc.connections?.[0].endpoints[0].id ?? "";
    const steps: Step[] = [
      { type: "streamListen", connectionId: cid, endpointId: eid, key: "ticks", variableId: doc.state?.variables[0].id ?? "" },
      { type: "streamStop", key: "ticks" },
    ];
    const n = createWidgetNode("Button") as WidgetNode;
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: { ...n, props: { ...(n as { props: object }).props, onPressed: { type: "flow", steps } } } as unknown as WidgetNode }));
    const all = Object.fromEntries(generateDart(doc, { project: true }).files.map((f) => [f.path, f.content]));
    expect(all["lib/shared/streams.dart"]).toContain("void listenStream<T>");
    expect(all["lib/features/home/presentation/home_screen.dart"]).toContain("listenStream('ticks', SocketClient.ticks()");
    expect(all["lib/features/home/presentation/home_screen.dart"]).toContain("stopStream('ticks')");
  });

  it("validates the variables used by an async phase", () => {
    const { doc, status, data } = base();
    const bad: Step = { type: "setAsync", op: "success", statusVariableId: data, dataVariableId: status };
    const errors = flowErrors(doc, stepsToFlow([bad]), { owner: { screenId: doc.screens[0].id }, event: "none" });
    expect(errors.some((e) => e.includes("status variable must be text"))).toBe(true);
    expect(errors.some((e) => e.includes("needs a JSON variable"))).toBe(true);
  });

  it("exports local cache read/write blocks with shared_preferences", () => {
    const { doc: startDoc, status } = base();
    const steps: Step[] = [
      { type: "cacheSet", key: "phase", value: { type: "value", value: '{"a":1}' } },
      { type: "cacheGet", key: "phase", variableId: status },
    ];
    const n = createWidgetNode("Button") as WidgetNode;
    const doc = ok(insertNode(startDoc, { parentId: startDoc.screens[0].root.id, node: { ...n, props: { ...(n as { props: object }).props, onPressed: { type: "flow", steps } } } as unknown as WidgetNode }));
    const all = Object.fromEntries(generateDart(doc, { project: true }).files.map((f) => [f.path, f.content]));
    expect(all["lib/shared/offline_cache.dart"]).toContain("class OfflineCache");
    const screen = all["lib/features/home/presentation/home_screen.dart"];
    expect(screen).toContain("OfflineCache.write('phase', '{\"a\":1}')");
    expect(screen).toContain("OfflineCache.read('phase')");
    expect(all["pubspec.yaml"]).toContain("shared_preferences:");
  });
});
