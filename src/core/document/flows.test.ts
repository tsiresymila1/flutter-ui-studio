import { describe, expect, it } from "vitest";
import { addScreen, addVariable, deleteScreen, deleteVariable, insertNode, renameFunction, setNodeProp } from "@/core/commands";
import { addFunction } from "@/core/commands";
import {
  actionSchema,
  createProject,
  createWidgetNode,
  functionHomes,
  validateInvariants,
  withoutNavigationTo,
  type ProjectDocument,
  type Step,
  type WidgetNode,
} from "./index";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const node = (type: "Button" | "TextField" | "Switch", props: Record<string, unknown> = {}): WidgetNode => {
  const n = createWidgetNode(type) as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, ...props } } as WidgetNode;
};
const flow = (...steps: Step[]) => ({ type: "flow" as const, steps });
const idOf = (d: ProjectDocument, name: string) => d.state?.variables.find((v) => v.name === name)?.id ?? "";
const withVars = () => {
  let doc = ok(addVariable(createProject("Fl"), { name: "email", type: "string" }));
  doc = ok(addVariable(doc, { name: "count", type: "int", initial: 0 }));
  doc = ok(addVariable(doc, { name: "ratio", type: "double", initial: 0 }));
  doc = ok(addVariable(doc, { name: "agree", type: "bool", initial: false }));
  return doc;
};
const errorsOf = (doc: ProjectDocument) => validateInvariants(doc).map((i) => i.message);
const put = (doc: ProjectDocument, n: WidgetNode) => ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: n }));
/** Adds a node without the command checks, to see what `validateInvariants` says about an imported document. */
const raw = (doc: ProjectDocument, n: WidgetNode): ProjectDocument => {
  const copy = structuredClone(doc);
  copy.screens[0].root.children.push(n);
  return copy;
};

describe("flow schema", () => {
  it("accepts every step kind and nested branches", () => {
    const parsed = actionSchema.safeParse(
      flow(
        { type: "call", name: "onLogin", args: [{ type: "variable", variableId: "v" }, { type: "value", value: 1 }], output: { name: "result", type: "bool" }, await: true, onError: [{ type: "snackbar", message: "Failed" }] },
        { type: "if", condition: { type: "and", items: [{ type: "compare", left: { type: "output", name: "result" }, op: "eq", right: { type: "value", value: true } }, { type: "not", item: { type: "compare", left: { type: "event" }, op: "ne", right: { type: "value", value: "" } } }] }, then: [{ type: "update", variableId: "v", op: "increment" }, { type: "navigate", screenId: "s", mode: "push" }], else: [{ type: "wait", ms: 500 }, { type: "back" }, { type: "terminate" }] },
      ),
    );
    expect(parsed.success).toBe(true);
  });

  it("rejects empty flows, bad names, ops, waits and one-item groups", () => {
    expect(actionSchema.safeParse({ type: "flow", steps: [] }).success).toBe(false);
    expect(actionSchema.safeParse(flow({ type: "wait", ms: 0 })).success).toBe(false);
    expect(actionSchema.safeParse(flow({ type: "wait", ms: 60_001 })).success).toBe(false);
    expect(actionSchema.safeParse(flow({ type: "call", name: "Bad Name" })).success).toBe(false);
    expect(actionSchema.safeParse(flow({ type: "update", variableId: "v", op: "double" as never })).success).toBe(false);
    expect(actionSchema.safeParse(flow({ type: "if", condition: { type: "and", items: [{ type: "not", item: { type: "compare", left: { type: "event" }, op: "eq", right: { type: "event" } } }] }, then: [] })).success).toBe(false);
    expect(actionSchema.safeParse(flow(...Array.from({ length: 101 }, (): Step => ({ type: "back" })))).success).toBe(false);
  });
});

describe("flow rules", () => {
  it("types update steps: set, numbers, toggle, reset", () => {
    const doc = withVars();
    const set = (variable: string, step: Partial<Step> & { op: never }) => raw(doc, node("Button", { onPressed: flow({ type: "update", variableId: idOf(doc, variable), ...step } as Step) }));
    expect(errorsOf(set("count", { op: "set", value: { type: "value", value: 3 } } as never))).toEqual([]);
    expect(errorsOf(set("ratio", { op: "set", value: { type: "value", value: 3 } } as never))).toEqual([]); // int fits double
    expect(errorsOf(set("count", { op: "set", value: { type: "value", value: 1.5 } } as never)).join()).toMatch(/cannot set int "count" to a double/);
    expect(errorsOf(set("email", { op: "set" } as never)).join()).toMatch(/needs a value/);
    expect(errorsOf(set("email", { op: "increment" } as never)).join()).toMatch(/needs a number variable/);
    expect(errorsOf(set("count", { op: "increment" } as never))).toEqual([]);
    expect(errorsOf(set("agree", { op: "toggle" } as never))).toEqual([]);
    expect(errorsOf(set("count", { op: "toggle" } as never)).join()).toMatch(/toggle needs a yes\/no variable/);
    expect(errorsOf(set("count", { op: "reset", value: { type: "value", value: 1 } } as never)).join()).toMatch(/reset takes no value/);
  });

  it("checks comparisons: same kinds only, numbers for ordering", () => {
    const doc = withVars();
    const cond = (left: unknown, op: string, right: unknown) => raw(doc, node("Button", { onPressed: flow({ type: "if", condition: { type: "compare", left, op, right } as never, then: [{ type: "back" }] }) }));
    const email = { type: "variable", variableId: idOf(doc, "email") };
    const count = { type: "variable", variableId: idOf(doc, "count") };
    const lit = (value: string | number | boolean) => ({ type: "value", value });
    expect(errorsOf(cond(email, "eq", lit("a")))).toEqual([]);
    expect(errorsOf(cond(count, "lt", lit(2.5)))).toEqual([]);
    expect(errorsOf(cond(email, "eq", lit(1))).join()).toMatch(/Cannot compare string = int/);
    expect(errorsOf(cond(email, "lt", lit("b"))).join()).toMatch(/only numbers can be ordered/);
    expect(errorsOf(cond(lit(true), "gt", lit(false))).join()).toMatch(/Cannot compare bool > bool/);
  });

  it("offers the event value only where the widget has one", () => {
    const doc = withVars();
    const useEvent = { type: "update", variableId: idOf(doc, "email"), op: "set", value: { type: "event" } } as Step;
    expect(errorsOf(raw(doc, node("TextField", { onChanged: flow(useEvent) })))).toEqual([]);
    expect(errorsOf(raw(doc, node("Button", { onPressed: flow(useEvent) }))).join()).toMatch(/no value to use/);
    // The event is typed: a bool switch value cannot be written to a text variable.
    expect(errorsOf(raw(doc, node("Switch", { onChanged: flow(useEvent) }))).join()).toMatch(/cannot set string "email" to a bool/);
  });

  it("scopes outputs to later steps, rejects clashes, error branches without await, and unreachable steps", () => {
    const doc = withVars();
    const useOut = (name: string): Step => ({ type: "snackbar", message: name });
    const callOut: Step = { type: "call", name: "load", output: { name: "result", type: "int" }, await: true };
    const cmp = (name: string): Step => ({ type: "if", condition: { type: "compare", left: { type: "output", name }, op: "gt", right: { type: "value", value: 0 } }, then: [{ type: "back" }] });
    expect(errorsOf(raw(doc, node("Button", { onPressed: flow(callOut, cmp("result")) })))).toEqual([]);
    expect(errorsOf(raw(doc, node("Button", { onPressed: flow(cmp("result"), callOut) }))).join()).toMatch(/"result" is not the output of an earlier call step/);
    expect(errorsOf(raw(doc, node("Button", { onPressed: flow(callOut, callOut) }))).join()).toMatch(/already defined/);
    expect(errorsOf(raw(doc, node("Button", { onPressed: flow({ type: "call", name: "load", output: { name: "ref", type: "int" } }) }))).join()).toMatch(/reserved/);
    expect(errorsOf(raw(doc, node("Button", { onPressed: flow({ type: "call", name: "load", onError: [useOut("x")] }) }))).join()).toMatch(/needs the call to be awaited/);
    expect(errorsOf(raw(doc, node("Button", { onPressed: flow({ type: "terminate" }, { type: "back" }) }))).join()).toMatch(/unreachable/);
    // An output created inside a branch is not visible after it.
    const inner: Step = { type: "if", condition: { type: "compare", left: { type: "value", value: 1 }, op: "eq", right: { type: "value", value: 1 } }, then: [callOut] };
    expect(errorsOf(raw(doc, node("Button", { onPressed: flow(inner, cmp("result")) }))).join()).toMatch(/not the output of an earlier call step/);
  });
});

describe("flows in the project", () => {
  it("setNodeProp refuses an invalid flow and accepts a valid one, in call-only slots too", () => {
    let doc = withVars();
    doc = put(doc, node("TextField"));
    const id = doc.screens[0].root.children[0].id;
    expect(setNodeProp(doc, id, "onChanged", flow({ type: "update", variableId: idOf(doc, "count"), op: "toggle" }))).toMatchObject({ ok: false });
    expect(setNodeProp(doc, id, "onChanged", flow({ type: "update", variableId: idOf(doc, "email"), op: "set", value: { type: "event" } }))).toMatchObject({ ok: true });
    expect(setNodeProp(doc, id, "onChanged", { type: "navigate", screenId: "x", mode: "push" })).toMatchObject({ ok: false }); // still not a plain navigate
  });

  it("counts variable uses inside flows and blocks deleting a used variable", () => {
    let doc = withVars();
    doc = put(doc, node("Button", { onPressed: flow({ type: "if", condition: { type: "compare", left: { type: "variable", variableId: idOf(doc, "count") }, op: "gt", right: { type: "value", value: 1 } }, then: [{ type: "update", variableId: idOf(doc, "agree"), op: "toggle" }] }) }));
    expect(deleteVariable(doc, idOf(doc, "count"))).toMatchObject({ ok: false, error: { code: "in-use" } });
    expect(deleteVariable(doc, idOf(doc, "agree"))).toMatchObject({ ok: false, error: { code: "in-use" } });
    expect(deleteVariable(doc, idOf(doc, "ratio"))).toMatchObject({ ok: true });
  });

  it("flags a screen variable used in a flow of another screen", () => {
    let doc = ok(addScreen(createProject("Fl"), { name: "Two" }));
    doc = ok(addVariable(doc, { name: "draft", type: "string", scope: { type: "screen", screenId: doc.screens[1].id } }));
    expect(setNodeProp(put(doc, node("Button")), doc.screens[0].root.children[0]?.id ?? "", "onPressed", flow({ type: "update", variableId: idOf(doc, "draft"), op: "reset" }))).toMatchObject({ ok: false });
  });

  it("renames a function in flow steps, and places a flow-called function by its screen", () => {
    let doc = ok(addFunction(createProject("Fl"), { name: "load" }));
    doc = put(doc, node("Button", { onPressed: flow({ type: "call", name: "load", await: true, onError: [{ type: "call", name: "load" }] }) }));
    expect(functionHomes(doc).get("load")).toEqual({ type: "feature", screenId: doc.screens[0].id });
    doc = ok(renameFunction(doc, doc.functions?.[0].id ?? "", "fetchAll"));
    expect(JSON.stringify(doc.screens)).not.toContain('"load"');
    expect((JSON.stringify(doc.screens).match(/fetchAll/g) ?? []).length).toBe(2);
  });

  it("deleting a screen strips navigate steps, and drops a flow left empty", () => {
    let doc = ok(addScreen(createProject("Fl"), { name: "Two" }));
    const target = doc.screens[1].id;
    doc = put(doc, node("Button", { onPressed: flow({ type: "navigate", screenId: target, mode: "push" }) }));
    doc = put(doc, node("Button", { onPressed: flow({ type: "snackbar", message: "hi" }, { type: "if", condition: { type: "compare", left: { type: "value", value: 1 }, op: "eq", right: { type: "value", value: 1 } }, then: [{ type: "navigate", screenId: target, mode: "replace" }, { type: "back" }] }) }));
    const after = ok(deleteScreen(doc, target));
    const [only, kept] = after.screens[0].root.children as unknown as { props: { onPressed?: { steps: Step[] } } }[];
    expect(only.props.onPressed).toBeUndefined();
    expect(kept.props.onPressed?.steps).toHaveLength(2);
    expect(JSON.stringify(after)).not.toContain(target);
    expect(validateInvariants(after)).toEqual([]);
    expect(withoutNavigationTo({ a: [{ type: "navigate", screenId: "z", mode: "push" }] }, "z")).toEqual({ a: [] });
  });
});
