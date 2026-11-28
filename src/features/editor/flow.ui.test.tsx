// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addVariable, setNodeProp } from "@/core/commands";
import { flowToSteps, locateNodeInProject, singleNodeFlow, stepsToFlow, variablesOf, type Condition, type FlowAction, type NodeBody, type Step } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { NodeForm, type FlowCtx } from "@/features/flows/NodeForm";
import { InspectorPanel } from "@/features/inspector/InspectorPanel";
import { useEditorStore } from "./store";

beforeAll(() => {
  // React Flow and Radix Select need a few browser APIs jsdom lacks.
  class RO {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= RO;
  (globalThis as { DOMMatrixReadOnly?: unknown }).DOMMatrixReadOnly ??= class {
    m22 = 1;
    constructor(public transform?: string) {}
  };
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

const store = () => useEditorStore.getState();
const doc = () => store().history.present;
const propsOf = (id: string) => (locateNodeInProject(doc(), id)?.node as { props: Record<string, unknown> }).props;
const flowOf = (id: string, prop: string) => propsOf(id)[prop] as FlowAction;
const stepsOf = (id: string, prop: string): Step[] => flowToSteps(flowOf(id, prop));
const idOf = (name: string) => variablesOf(doc()).find((v) => v.name === name)?.id ?? "";

/** Opens a Radix select and picks an option (pointer events, as a user would). */
function pick(trigger: HTMLElement, option: string | RegExp) {
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("option", { name: option }));
}

beforeEach(() => {
  act(() => store().loadProject(createShowcaseProject()));
  act(() => void store().run((d) => addVariable(d, { name: "count", type: "int", initial: 0 })));
  act(() => void store().run((d) => addVariable(d, { name: "agree", type: "bool", initial: false })));
});
afterEach(cleanup);

describe("flow editor", () => {
  it("turns a simple action into a one-node flow and opens the graph editor (no native select anywhere)", () => {
    act(() => store().select("s-btn")); // navigates to the details screen
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Open On press in the flow editor"));
    expect(stepsOf("s-btn", "onPressed")).toMatchObject([{ type: "navigate" }]);
    const editor = screen.getByRole("dialog");
    expect(within(editor).getByLabelText("Flow canvas")).toBeTruthy();
    expect(within(editor).getByLabelText("Nodes")).toBeTruthy();
    expect(editor.querySelectorAll("select")).toHaveLength(0);
    expect(document.querySelectorAll("select")).toHaveLength(0);
  });

  it("adds a node from the palette at the end of the flow", () => {
    act(() => void store().run((d) => setNodeProp(d, "s-btn", "onPressed", stepsToFlow([{ type: "back" }]))));
    act(() => store().select("s-btn"));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Edit On press flow"));
    fireEvent.click(within(screen.getByLabelText("Nodes")).getByRole("button", { name: /Show snackbar/ }));
    // Nothing is selected: the new node goes at the end of the main chain.
    expect(stepsOf("s-btn", "onPressed").map((s) => s.type)).toEqual(["back", "snackbar"]);
  });

  it("groups the palette and adds a dialog and an HTTP node with their own ports and settings", () => {
    act(() => void store().run((d) => setNodeProp(d, "s-btn", "onPressed", stepsToFlow([{ type: "back" }]))));
    act(() => store().select("s-btn"));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Edit On press flow"));
    const palette = within(screen.getByLabelText("Nodes"));
    for (const group of ["Logic", "Data", "Screen", "Network", "Device"]) expect(palette.getByText(group)).toBeTruthy();
    for (const kind of [/Show dialog/, /Show bottom sheet/, /HTTP request/, /Local storage/, /Open URL/, /Copy to clipboard/, /^Share$/, /Haptic feedback/]) expect(palette.getByRole("button", { name: kind })).toBeTruthy();
    fireEvent.click(palette.getByRole("button", { name: /Show dialog/ }));
    fireEvent.click(palette.getByRole("button", { name: /HTTP request/ }));
    // The new dialog is selected, so the next node goes on its first free port (confirmed).
    expect(stepsOf("s-btn", "onPressed")).toMatchObject([{ type: "back" }, { type: "dialog", then: [{ type: "http", method: "GET" }] }]);
    expect(screen.getByText("✓ confirmed")).toBeTruthy();
    expect(screen.getByText("✗ cancelled")).toBeTruthy();
  });

  it("names the flow from the header (kept as you type, cleared when emptied) and shows it on the inspector button", () => {
    act(() => void store().run((d) => setNodeProp(d, "s-btn", "onPressed", singleNodeFlow({ type: "back" }))));
    act(() => store().select("s-btn"));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Edit On press flow"));
    const name = screen.getByLabelText("Flow name") as HTMLInputElement;
    fireEvent.change(name, { target: { value: "  Login user  " } });
    fireEvent.blur(name);
    expect(flowOf("s-btn", "onPressed").name).toBe("Login user");
    fireEvent.click(screen.getByLabelText("Close action flow"));
    expect(screen.getByLabelText("Edit On press flow").textContent).toContain("“Login user”");
    fireEvent.click(screen.getByLabelText("Edit On press flow"));
    const again = screen.getByLabelText("Flow name") as HTMLInputElement;
    fireEvent.change(again, { target: { value: "" } });
    fireEvent.blur(again);
    expect(flowOf("s-btn", "onPressed").name).toBeUndefined();
  });

  it("drops a node dragged from the palette onto the canvas, unlinked until you connect it", () => {
    act(() => void store().run((d) => setNodeProp(d, "s-btn", "onPressed", singleNodeFlow({ type: "back" }))));
    act(() => store().select("s-btn"));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Edit On press flow"));
    const palette = within(screen.getByLabelText("Nodes"));
    const item = palette.getByRole("button", { name: /Show snackbar/ });
    expect(item.getAttribute("draggable")).toBe("true");
    const data = new Map<string, string>();
    const dataTransfer = { setData: (k: string, v: string) => data.set(k, v), getData: (k: string) => data.get(k) ?? "", types: ["application/x-flow-node"], effectAllowed: "", dropEffect: "" };
    fireEvent.dragStart(item, { dataTransfer });
    const canvas = screen.getByLabelText("Flow canvas");
    fireEvent.dragOver(canvas, { dataTransfer });
    fireEvent.drop(canvas, { dataTransfer, clientX: 300, clientY: 200 });
    const flow = flowOf("s-btn", "onPressed");
    expect(flow.nodes.map((n) => n.body.type)).toEqual(["back", "snackbar"]);
    // dropped, not attached: the chain from Start is unchanged
    expect(flowToSteps(flow).map((s) => s.type)).toEqual(["back"]);
  });

  it("closes with Escape or Done", () => {
    act(() => void store().run((d) => setNodeProp(d, "s-btn", "onPressed", singleNodeFlow({ type: "back" }))));
    act(() => store().select("s-btn"));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Edit On press flow"));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByLabelText("Edit On press flow"));
    fireEvent.click(screen.getByLabelText("Close action flow"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("palette: search filters nodes, groups collapse, and unavailable nodes are hidden until asked", () => {
    act(() => store().select("s-btn"));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Open On press in the flow editor"));

    // Nodes that cannot be added yet do not clutter the palette by default.
    expect(screen.queryByRole("button", { name: /Get from JSON/ })).toBeNull();
    fireEvent.click(screen.getByLabelText("Show unavailable nodes"));
    expect(screen.getByRole("button", { name: /Get from JSON/ })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Search nodes"), { target: { value: "edge function" } });
    expect(screen.queryByRole("button", { name: /Condition \(if \/ else\)/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Edge Function/ })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Search nodes"), { target: { value: "nothing matches this" } });
    expect(screen.getByText(/No available node matches/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Search nodes"), { target: { value: "" } });
    fireEvent.click(screen.getByLabelText("Collapse Supabase nodes"));
    expect(screen.queryByRole("button", { name: /Edge Function/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Condition \(if \/ else\)/ })).toBeTruthy();
  });
});

describe("node form (Radix selects)", () => {
  const ctx = (event: FlowCtx["event"] = null): FlowCtx => ({
    connections: [],
    variables: variablesOf(doc()),
    screens: [{ id: "scr_details", name: "Details" }],
    functionNames: ["load"],
    declared: {},
    streamKeys: [],
    event,
  });
  const form = (body: NodeBody, onChange: (b: NodeBody) => void, event: FlowCtx["event"] = null, outputs: { name: string; type: "int" }[] = []) =>
    render(<NodeForm body={body} ctx={ctx(event)} outputs={outputs} onChange={onChange} />);
  const sbCtx = (): FlowCtx => ({
    ...ctx(),
    variables: [
      { id: "v-rows", name: "rows", type: "json", initial: "null", scope: { type: "app" } },
      { id: "v-text", name: "email", type: "string", initial: "", scope: { type: "app" } },
      { id: "v-bool", name: "ready", type: "bool", initial: false, scope: { type: "app" } },
      { id: "v-count", name: "index", type: "int", initial: 0, scope: { type: "app" } },
    ],
    streamKeys: ["todos", "events"],
  });
  const sbForm = (body: NodeBody, onChange: (b: NodeBody) => void) => render(<NodeForm body={body} ctx={sbCtx()} outputs={[]} onChange={onChange} />);

  it("updates a variable: choose the variable, then an operation that fits its type", () => {
    let last: NodeBody | null = null;
    form({ type: "update", variableId: idOf("count"), op: "reset" }, (b) => (last = b));
    pick(screen.getByLabelText("Operation"), "Increase by");
    expect(last).toMatchObject({ type: "update", op: "increment", value: { type: "value", value: 1 } });
    cleanup();
    form({ type: "update", variableId: idOf("agree"), op: "reset" }, (b) => (last = b));
    pick(screen.getByLabelText("Operation"), "Toggle");
    expect(last).toMatchObject({ op: "toggle" });
    cleanup();
    // a text operation is not offered for a yes/no variable
    form({ type: "update", variableId: idOf("agree"), op: "reset" }, () => {});
    fireEvent.pointerDown(screen.getByLabelText("Operation"), { button: 0, pointerType: "mouse" });
    fireEvent.click(screen.getByLabelText("Operation"));
    expect(screen.queryByRole("option", { name: "Increase by" })).toBeNull();
  });

  it("offers the event value only when the widget has one", () => {
    const body: NodeBody = { type: "update", variableId: idOf("count"), op: "set", value: { type: "value", value: 1 } };
    form(body, () => {}, null);
    fireEvent.pointerDown(screen.getByLabelText("Value source"), { button: 0, pointerType: "mouse" });
    fireEvent.click(screen.getByLabelText("Value source"));
    expect(screen.queryByRole("option", { name: /Event value/ })).toBeNull();
    cleanup();
    form(body, () => {}, "int");
    fireEvent.pointerDown(screen.getByLabelText("Value source"), { button: 0, pointerType: "mouse" });
    fireEvent.click(screen.getByLabelText("Value source"));
    expect(screen.getByRole("option", { name: /Event value \(integer\)/ })).toBeTruthy();
  });

  it("calls a function with an argument, waits for it and saves the result", () => {
    let body: NodeBody = { type: "call", name: "load" };
    const { rerender } = form(body, (b) => (body = b));
    fireEvent.click(screen.getByLabelText("Add argument"));
    expect(body).toMatchObject({ args: [{ type: "value", value: "" }] });
    fireEvent.click(screen.getByLabelText("Wait for the function to finish"));
    expect(body).toMatchObject({ await: true });
    rerender(<NodeForm body={body} ctx={ctx()} outputs={[]} onChange={(b) => (body = b)} />);
    fireEvent.click(screen.getByLabelText("Save the result"));
    expect(body).toMatchObject({ output: { name: "result", type: "string" } });
  });

  it("builds a condition from an earlier call's result, with all/any rows", () => {
    let body: NodeBody = { type: "if", condition: { type: "compare", left: { type: "output", name: "total" }, op: "gt", right: { type: "value", value: 1 } } };
    const { rerender } = form(body, (b) => (body = b), null, [{ name: "total", type: "int" }]);
    expect(screen.getByLabelText("Condition left result")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Add Condition row"));
    expect(body).toMatchObject({ condition: { type: "and", items: [{ type: "compare" }, { type: "compare" }] } });
    rerender(<NodeForm body={body} ctx={ctx()} outputs={[{ name: "total", type: "int" }]} onChange={(b) => (body = b)} />);
    pick(screen.getByLabelText("Condition join"), "Any of these is true");
    expect(body).toMatchObject({ condition: { type: "or" } });
  });

  it("edits nested and/or groups instead of keeping them as is", () => {
    const nested: Condition = { type: "or", items: [
      { type: "and", items: [{ type: "compare", left: { type: "value", value: "a" }, op: "eq", right: { type: "value", value: "a" } }, { type: "compare", left: { type: "value", value: "b" }, op: "eq", right: { type: "value", value: "b" } }] },
      { type: "compare", left: { type: "value", value: "c" }, op: "eq", right: { type: "value", value: "c" } },
    ] };
    let body: NodeBody = { type: "if", condition: nested };
    const { rerender } = form(body, (b) => (body = b));
    expect(screen.getByLabelText("Condition join")).toBeTruthy();
    expect(screen.getByLabelText("Condition 1 join")).toBeTruthy();
    expect(screen.getByLabelText("Condition 1 1 comparison")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Add Condition 1 row"));
    expect(body.condition).toMatchObject({ type: "or", items: [{ type: "and", items: [{}, {}, {}] }, {}] });
    rerender(<NodeForm body={body} ctx={ctx()} outputs={[]} onChange={(b) => (body = b)} />);
    pick(screen.getByLabelText("Condition 1 join"), "All of these are true");
    expect(body.condition).toMatchObject({ type: "or", items: [{ type: "and" }, {}] });
  });

  it("every control of every node kind has an accessible name", () => {
    const bodies: NodeBody[] = [
      { type: "update", variableId: idOf("count"), op: "increment", value: { type: "value", value: 1 } },
      { type: "call", name: "load", args: [{ type: "variable", variableId: idOf("count") }], output: { name: "total", type: "int" }, await: true },
      { type: "if", condition: { type: "and", items: [{ type: "compare", left: { type: "value", value: 1 }, op: "eq", right: { type: "value", value: 1 } }, { type: "not", item: { type: "compare", left: { type: "variable", variableId: idOf("agree") }, op: "eq", right: { type: "value", value: true } } }] } },
      { type: "repeat", count: { type: "value", value: 3 } },
      { type: "while", condition: { type: "compare", left: { type: "variable", variableId: idOf("count") }, op: "lt", right: { type: "value", value: 5 } } },
      { type: "navigate", screenId: "scr_details", mode: "push" },
      { type: "snackbar", message: "hi" },
      { type: "wait", ms: 10 },
      { type: "back" },
      { type: "terminate" },
      { type: "supabaseAuth", op: "oauth", provider: "github" },
      { type: "supabaseTable", op: "select", table: "todos", filters: [], variableId: "v-rows" },
      { type: "supabaseRpc", name: "get_total" },
      { type: "supabaseFunction", name: "send-mail" },
      { type: "supabaseStorage", op: "publicUrl", bucket: "avatars", path: { type: "value", value: "a.png" }, into: "v-text" },
      { type: "supabaseUser", emailInto: "v-text", signedInInto: "v-bool" },
      { type: "supabaseStream", key: "todos", table: "todos", filters: [], primaryKey: "id", variableId: "v-rows" },
      { type: "supabaseStreamStop", key: "todos" },
      { type: "elseIf", condition: { type: "compare", left: { type: "value", value: "a" }, op: "eq", right: { type: "value", value: "a" } } },
      { type: "forEach", listVariableId: "v-rows", itemVariableId: "v-rows" },
      { type: "setMany", changes: [{ variableId: "v-text", op: "set", value: { type: "value", value: "x" } }] },
      { type: "log", message: { type: "value", value: "hi" } },
    ];
    for (const body of bodies) {
      const { container } = sbForm(body, () => {});
      for (const el of container.querySelectorAll<HTMLElement>("button, input, [role=combobox], textarea")) {
        const labels = (el as HTMLInputElement).labels ? Array.from((el as HTMLInputElement).labels ?? []).map((l) => l.textContent?.trim()).join("") : "";
        expect(el.getAttribute("aria-label") || labels || el.textContent?.trim(), `${body.type}: ${el.outerHTML.slice(0, 80)}`).toBeTruthy();
      }
      cleanup();
    }
  });

  it("supabase account form shows only the fields the chosen action needs", () => {
    let body: NodeBody = { type: "supabaseAuth", op: "signIn", email: { type: "value", value: "a@b.co" }, password: { type: "value", value: "pw" } };
    sbForm(body, (b) => (body = b));
    expect(screen.getByLabelText("Password value")).toBeTruthy();
    pick(screen.getByLabelText("Account action"), "Email me a magic link");
    expect(body).toMatchObject({ type: "supabaseAuth", op: "magicLink" });
    expect(body).not.toHaveProperty("password");
    cleanup();

    const { rerender } = sbForm(body, (b) => (body = b));
    expect(screen.getByLabelText("Email value")).toBeTruthy();
    expect(screen.queryByLabelText("Password value")).toBeNull();
    pick(screen.getByLabelText("Account action"), "Sign in with a provider");
    expect(body).toMatchObject({ op: "oauth", provider: "google" });
    rerender(<NodeForm body={body} ctx={sbCtx()} outputs={[]} onChange={(b) => (body = b)} />);
    expect(screen.getByLabelText("Sign-in provider")).toBeTruthy();
    expect(screen.queryByLabelText("Email value")).toBeNull();
  });

  it("supabase table form switches operations and edits filter operators", () => {
    let body: NodeBody = { type: "supabaseTable", op: "select", table: "todos", filters: [{ column: "age", value: { type: "value", value: 18 } }], variableId: "v-rows" };
    const { rerender } = sbForm(body, (b) => (body = b));
    pick(screen.getByLabelText("Filter operator 1"), ">");
    expect(body).toMatchObject({ filters: [{ op: "gt" }] });
    expect(screen.getByLabelText("JSON variable for the rows")).toBeTruthy();

    pick(screen.getByLabelText("Table operation"), "Insert or update (upsert)");
    expect(body).toMatchObject({ op: "upsert", filters: [] });
    expect(body).not.toHaveProperty("variableId");
    rerender(<NodeForm body={body} ctx={sbCtx()} outputs={[]} onChange={(b) => (body = b)} />);
    expect(screen.getByLabelText("Conflict column")).toBeTruthy();
    expect(screen.queryByLabelText("Filter column 1")).toBeNull();
  });

  it("stop-listening offers the names of streams already in the project", () => {
    sbForm({ type: "supabaseStreamStop", key: "todos" }, () => {});
    expect(screen.getByLabelText("Stream to stop")).toBeTruthy();
    pick(screen.getByLabelText("Stream to stop"), "events");
  });

  it("for-each form offers a different item variable and an integer index", () => {
    let body: NodeBody = { type: "forEach", listVariableId: "v-rows", itemVariableId: "v-rows" };
    const { rerender } = sbForm(body, (b) => (body = b));
    expect(screen.getByLabelText("Item variable")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Max items"), { target: { value: "20" } });
    expect(body).toMatchObject({ max: 20 });
    rerender(<NodeForm body={body} ctx={sbCtx()} outputs={[]} onChange={(b) => (body = b)} />);
    pick(screen.getByLabelText("Index variable"), "index");
    expect(body).toMatchObject({ indexVariableId: "v-count" });
  });

  it("bulk-update form adds, edits and removes changes", () => {
    let body: NodeBody = { type: "setMany", changes: [{ variableId: "v-text", op: "reset" }] };
    const { rerender } = sbForm(body, (b) => (body = b));
    fireEvent.click(screen.getByLabelText("Add a variable to update"));
    expect(body).toMatchObject({ changes: [{ variableId: "v-text" }, { variableId: "v-bool", op: "reset" }] });
    rerender(<NodeForm body={body} ctx={sbCtx()} outputs={[]} onChange={(b) => (body = b)} />);
    expect(screen.getAllByLabelText("Operation 1")[0]).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Remove update 1"));
    expect(body).toMatchObject({ changes: [{ variableId: "v-bool" }] });
  });

  it("else-if and log forms expose their condition and message", () => {
    let body: NodeBody = { type: "elseIf", condition: { type: "compare", left: { type: "value", value: "a" }, op: "eq", right: { type: "value", value: "a" } } };
    sbForm(body, (b) => (body = b));
    expect(screen.getByLabelText("Condition left value")).toBeTruthy();
    cleanup();
    sbForm({ type: "log", message: { type: "value", value: "hi" } }, () => {});
    expect(screen.getByLabelText("Message value")).toBeTruthy();
  });
});
