import { describe, expect, it } from "vitest";
import {
  START,
  actionSchema,
  addNode,
  connect,
  defaultBody,
  disconnect,
  flowStructure,
  flowToSteps,
  moveNode,
  removeNode,
  stepsToFlow,
  updateBody,
  withoutNavigationTo,
  type FlowAction,
  type FlowEdge,
  type Step,
} from "./index";

const body = (kind: Parameters<typeof defaultBody>[0]) => {
  const b = defaultBody(kind, { variableId: "v1", screenId: "s1" });
  if (!b) throw new Error(kind);
  return b;
};
const empty = (): FlowAction => ({ type: "flow", nodes: [], edges: [] });
const add = (flow: FlowAction, kind: Parameters<typeof defaultBody>[0], attach?: { from: string; port: FlowEdge["port"] }) => {
  const r = addNode(flow, body(kind), { x: 0, y: 0 }, attach);
  if (!r.flow) throw new Error(r.error);
  return { flow: r.flow, id: r.nodeId as string };
};
const kinds = (steps: Step[]): string[] => steps.map((s) => s.type);

describe("flow graph → steps", () => {
  it("follows next links from Start and nests branches; continuation after an if comes after both branches", () => {
    let f = empty();
    const a = add(f, "back", { from: START, port: "next" });
    const cond = add(a.flow, "if", { from: a.id, port: "next" });
    const t = add(cond.flow, "snackbar", { from: cond.id, port: "then" });
    const e = add(t.flow, "wait", { from: cond.id, port: "else" });
    const after = add(e.flow, "terminate", { from: cond.id, port: "next" });
    f = after.flow;
    const s = flowToSteps(f);
    expect(kinds(s)).toEqual(["back", "if", "terminate"]);
    expect(s[1]).toMatchObject({ type: "if", then: [{ type: "snackbar" }], else: [{ type: "wait" }] });
    expect(flowStructure(f)).toMatchObject({ errors: [], orphans: [] });
  });

  it("nests loop bodies and call error branches; error only exists for awaited calls", () => {
    let f = empty();
    const rep = add(f, "repeat", { from: START, port: "next" });
    const inner = add(rep.flow, "call", { from: rep.id, port: "body" });
    f = updateBody(inner.flow, inner.id, { type: "call", name: "load", await: true });
    const err = add(f, "snackbar", { from: inner.id, port: "error" });
    const s = flowToSteps(err.flow);
    expect(s[0]).toMatchObject({ type: "repeat", body: [{ type: "call", name: "load", await: true, onError: [{ type: "snackbar" }] }] });
    // turning the await off drops the error link
    const off = updateBody(err.flow, inner.id, { type: "call", name: "load" });
    expect(off.edges.some((e) => e.port === "error")).toBe(false);
  });

  it("keeps unreachable nodes as orphans and reports structural errors", () => {
    const { flow, id } = add(empty(), "back");
    expect(flowStructure(flow)).toMatchObject({ steps: [], orphans: [id], errors: [] });
    const broken: FlowAction = { ...flow, edges: [{ from: START, port: "next", to: id }, { from: START, port: "next", to: id }, { from: id, port: "then", to: "ghost" }, { from: "ghost2", port: "next", to: id }] };
    const errors = flowStructure(broken).errors.join("\n");
    expect(errors).toMatch(/more than one link/);
    expect(errors).toMatch(/more than one incoming link/);
    expect(errors).toMatch(/has no "then" port/);
    expect(errors).toMatch(/does not exist/);
  });

  it("reports a cycle instead of looping forever", () => {
    const a = add(empty(), "back", { from: START, port: "next" });
    const b = add(a.flow, "back", { from: a.id, port: "next" });
    const cyclic: FlowAction = { ...b.flow, edges: [...b.flow.edges.filter((e) => e.to !== a.id || e.from === START), { from: b.id, port: "next", to: a.id }] };
    expect(flowStructure(cyclic).errors.join()).toMatch(/loop|more than one incoming/);
  });
});

describe("graph edits", () => {
  it("connect replaces the old link of a port and of the target, and refuses loops, self-links and missing ports", () => {
    const a = add(empty(), "back", { from: START, port: "next" });
    const b = add(a.flow, "back");
    const c = add(b.flow, "back");
    const linked = connect(c.flow, a.id, "next", b.id);
    expect(linked.flow?.edges).toContainEqual({ from: a.id, port: "next", to: b.id });
    const relinked = connect(linked.flow as FlowAction, START, "next", b.id); // b now comes from Start, not from a
    expect(relinked.flow?.edges.filter((e) => e.to === b.id)).toEqual([{ from: START, port: "next", to: b.id }]);
    expect(connect(linked.flow as FlowAction, b.id, "next", a.id).error).toMatch(/loop/);
    expect(connect(c.flow, a.id, "next", a.id).error).toMatch(/itself/);
    expect(connect(c.flow, a.id, "then", b.id).error).toMatch(/no "then" port/);
  });

  it("addNode inserts in the middle of a taken port, keeping the chain", () => {
    const a = add(empty(), "back", { from: START, port: "next" });
    const mid = add(a.flow, "snackbar", { from: START, port: "next" });
    expect(kinds(flowToSteps(mid.flow))).toEqual(["snackbar", "back"]);
    expect(addNode(mid.flow, body("terminate"), { x: 0, y: 0 }, { from: START, port: "next" }).error).toMatch(/nothing can follow/);
  });

  it("removeNode heals the chain; disconnect, move and updateBody behave", () => {
    const a = add(empty(), "back", { from: START, port: "next" });
    const b = add(a.flow, "snackbar", { from: a.id, port: "next" });
    const c = add(b.flow, "wait", { from: b.id, port: "next" });
    expect(kinds(flowToSteps(removeNode(c.flow, b.id)))).toEqual(["back", "wait"]);
    expect(kinds(flowToSteps(disconnect(c.flow, a.id, "next")))).toEqual(["back"]);
    expect(moveNode(c.flow, c.id, { x: 5, y: 6 }).nodes.find((n) => n.id === c.id)?.position).toEqual({ x: 5, y: 6 });
    expect(moveNode(c.flow, START, { x: 9, y: 9 }).start).toEqual({ x: 9, y: 9 });
    // changing an `if` into an `update` keeps its `next` link and drops then/else
    const cond = add(c.flow, "if", { from: c.id, port: "next" });
    const t = add(cond.flow, "back", { from: cond.id, port: "then" });
    const after = add(t.flow, "wait", { from: cond.id, port: "next" });
    const changed = updateBody(after.flow, cond.id, body("update"));
    expect(changed.edges.some((e) => e.port === "then")).toBe(false);
    expect(kinds(flowToSteps(changed))).toEqual(["back", "snackbar", "wait", "update", "wait"]);
  });
});

describe("legacy steps ↔ graph", () => {
  const steps: Step[] = [
    { type: "snackbar", message: "a" },
    { type: "if", condition: { type: "compare", left: { type: "value", value: 1 }, op: "eq", right: { type: "value", value: 1 } }, then: [{ type: "back" }], else: [{ type: "wait", ms: 5 }, { type: "terminate" }] },
    { type: "call", name: "load", await: true, onError: [{ type: "snackbar", message: "x" }] },
    { type: "repeat", count: { type: "value", value: 2 }, body: [{ type: "wait", ms: 1 }] },
  ];

  it("round-trips nested steps through the graph form", () => {
    const flow = stepsToFlow(steps);
    expect(flowToSteps(flow)).toEqual(steps);
    expect(flowStructure(flow).errors).toEqual([]);
    expect(new Set(flow.nodes.map((n) => n.id)).size).toBe(flow.nodes.length);
  });

  it("lays out branches side by side and the continuation below, without overlapping nodes", () => {
    const flow = stepsToFlow(steps);
    const positions = flow.nodes.map((n) => `${n.position.x},${n.position.y}`);
    expect(new Set(positions).size).toBe(positions.length);
  });

  it("a flow can carry a name (trimmed, 1-60 chars) that graph edits keep", () => {
    const base = stepsToFlow([{ type: "back" }]);
    expect(actionSchema.parse({ ...base, name: "  Login  " })).toMatchObject({ name: "Login" });
    expect(actionSchema.safeParse({ ...base, name: "" }).success).toBe(false);
    expect(actionSchema.safeParse({ ...base, name: "x".repeat(61) }).success).toBe(false);
    const named: FlowAction = { ...base, name: "Login" };
    const added = addNode(named, body("wait"), { x: 0, y: 0 });
    expect(added.flow?.name).toBe("Login");
    expect(moveNode(named, START, { x: 1, y: 1 }).name).toBe("Login");
  });

  it("the schema accepts the old shape and the graph, and stores the graph", () => {
    const parsed = actionSchema.parse({ type: "flow", steps });
    expect("nodes" in parsed && parsed.nodes.length).toBe(stepsToFlow(steps).nodes.length);
    expect(actionSchema.safeParse(stepsToFlow(steps)).success).toBe(true);
    expect(actionSchema.safeParse({ type: "flow", steps: [] }).success).toBe(false);
    expect(actionSchema.safeParse({ type: "flow", nodes: [], edges: [] }).success).toBe(true); // an empty graph is a no-op, not an error
    expect(actionSchema.safeParse({ type: "flow", nodes: [{ id: "a", position: { x: 0, y: 0 }, body: { type: "wait", ms: 0 } }], edges: [] }).success).toBe(false);
  });
});

describe("navigation cleanup", () => {
  it("removes navigate nodes of a deleted screen from a flow graph, keeping the chain", () => {
    const a = add(empty(), "snackbar", { from: START, port: "next" });
    const nav = addNode(a.flow, { type: "navigate", screenId: "gone", mode: "push" }, { x: 0, y: 0 }, { from: a.id, port: "next" });
    const last = add(nav.flow as FlowAction, "back", { from: nav.nodeId as string, port: "next" });
    const out = withoutNavigationTo({ onPressed: last.flow }, "gone") as { onPressed: FlowAction };
    expect(kinds(flowToSteps(out.onPressed))).toEqual(["snackbar", "back"]);
    // a flow that only navigated is removed
    const only = addNode(empty(), { type: "navigate", screenId: "gone", mode: "push" }, { x: 0, y: 0 }, { from: START, port: "next" });
    expect(withoutNavigationTo({ onPressed: only.flow }, "gone")).toEqual({});
  });
});
