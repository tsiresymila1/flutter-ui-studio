// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addVariable, setNodeProp } from "@/core/commands";
import { locateNodeInProject, variablesOf } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { InspectorPanel } from "@/features/inspector/InspectorPanel";
import { useEditorStore } from "./store";

HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

const store = () => useEditorStore.getState();
const doc = () => store().history.present;
const propsOf = (id: string) => (locateNodeInProject(doc(), id)?.node as { props: Record<string, unknown> }).props;
const steps = (id: string, prop: string) => (propsOf(id)[prop] as { type: string; steps: { type: string }[] }).steps;
const idOf = (name: string) => variablesOf(doc()).find((v) => v.name === name)?.id ?? "";
const dialog = () => screen.getByRole("dialog", { hidden: true });

beforeEach(() => {
  act(() => store().loadProject(createShowcaseProject()));
  act(() => void store().run((d) => addVariable(d, { name: "count", type: "int", initial: 0 })));
  act(() => void store().run((d) => addVariable(d, { name: "agree", type: "bool", initial: false })));
});
afterEach(cleanup);

describe("flow editor", () => {
  it("turns a simple action into a one-step flow and opens the editor", () => {
    act(() => store().select("s-btn")); // navigates to the details screen
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Open On press in the flow editor"));
    expect(steps("s-btn", "onPressed")).toMatchObject([{ type: "navigate" }]);
    expect(within(dialog()).getByLabelText("Flow step 1 screen")).toBeTruthy();
  });

  it("adds steps (update, condition, snackbar), edits them and removes one", () => {
    act(() => store().select("s-btn"));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Open On press in the flow editor"));
    const d = within(dialog());
    fireEvent.change(d.getByLabelText("Flow add step"), { target: { value: "update" } });
    fireEvent.change(d.getByLabelText("Flow step 2 variable"), { target: { value: idOf("count") } });
    fireEvent.change(d.getByLabelText("Flow step 2 operation"), { target: { value: "increment" } });
    expect(steps("s-btn", "onPressed")[1]).toMatchObject({ type: "update", op: "increment", value: { type: "value", value: 1 } });
    fireEvent.change(d.getByLabelText("Flow add step"), { target: { value: "if" } });
    fireEvent.change(d.getByLabelText("Flow step 3 › then add step"), { target: { value: "snackbar" } });
    fireEvent.change(d.getByLabelText("Flow step 3 › then step 1 message"), { target: { value: "Saved" } });
    expect(steps("s-btn", "onPressed")[2]).toMatchObject({ type: "if", then: [{ type: "snackbar", message: "Saved" }] });
    fireEvent.click(d.getByLabelText("Delete Flow step 2"));
    expect(steps("s-btn", "onPressed").map((s) => s.type)).toEqual(["navigate", "if"]);
    fireEvent.click(d.getByLabelText("Move Flow step 2 up"));
    expect(steps("s-btn", "onPressed").map((s) => s.type)).toEqual(["if", "navigate"]);
  });

  it("builds a condition with several rows and an else branch", () => {
    act(() => void store().run((d) => setNodeProp(d, "s-btn", "onPressed", { type: "flow", steps: [{ type: "if", condition: { type: "compare", left: { type: "variable", variableId: idOf("count") }, op: "gt", right: { type: "value", value: 1 } }, then: [{ type: "back" }] }] })));
    act(() => store().select("s-btn"));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Edit On press flow"));
    const d = within(dialog());
    fireEvent.click(d.getByLabelText("Add Flow step 1 condition row"));
    fireEvent.change(d.getByLabelText("Flow step 1 condition join"), { target: { value: "or" } });
    const cond = (steps("s-btn", "onPressed")[0] as unknown as { condition: { type: string; items: unknown[] } }).condition;
    expect(cond.type).toBe("or");
    expect(cond.items).toHaveLength(2);
    fireEvent.click(d.getByLabelText("Flow step 1 add else"));
    fireEvent.change(d.getByLabelText("Flow step 1 › else add step"), { target: { value: "terminate" } });
    expect((steps("s-btn", "onPressed")[0] as unknown as { else: { type: string }[] }).else).toEqual([{ type: "terminate" }]);
  });

  it("offers the event value only for widgets that have one, and shows what the document refuses", () => {
    act(() => void store().run((d) => setNodeProp(d, "s-btn", "onPressed", { type: "flow", steps: [{ type: "update", variableId: idOf("count"), op: "set", value: { type: "value", value: 1 } }] })));
    act(() => store().select("s-btn"));
    const first = render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Edit On press flow"));
    const source = within(dialog()).getByLabelText("Flow step 1 value source") as HTMLSelectElement;
    expect([...source.options].map((o) => o.value)).not.toContain("event");
    first.unmount();
    cleanup();
    act(() => void store().run((d) => setNodeProp(d, "s-switch", "onChanged", { type: "flow", steps: [{ type: "update", variableId: idOf("agree"), op: "set", value: { type: "value", value: true } }] })));
    act(() => store().select("s-switch"));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Edit On change flow"));
    const d = within(dialog());
    const withEvent = d.getByLabelText("Flow step 1 value source") as HTMLSelectElement;
    expect([...withEvent.options].map((o) => o.value)).toContain("event");
    // A text variable cannot receive the switch's yes/no value: the change is refused and explained.
    fireEvent.change(d.getByLabelText("Flow step 1 variable"), { target: { value: idOf("count") } });
    fireEvent.change(d.getByLabelText("Flow step 1 value source"), { target: { value: "event" } });
    expect(screen.getAllByRole("alert", { hidden: true }).map((a) => a.textContent).join("|")).toMatch(/Not applied: .*cannot set int "count" to a bool/);
  });

  it("calls a function with arguments, saves its result and handles errors", () => {
    act(() => void store().run((d) => setNodeProp(d, "s-btn", "onPressed", { type: "flow", steps: [{ type: "call", name: "load" }] })));
    act(() => store().select("s-btn"));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Edit On press flow"));
    const d = within(dialog());
    fireEvent.click(d.getByLabelText("Flow step 1 wait for the result"));
    fireEvent.click(d.getByLabelText("Flow step 1 save the result"));
    fireEvent.click(d.getByLabelText("Flow step 1 handle errors"));
    fireEvent.change(d.getByLabelText("Flow step 1 › on error add step"), { target: { value: "snackbar" } });
    fireEvent.click(d.getByLabelText("Add Flow step 1 argument"));
    expect(steps("s-btn", "onPressed")[0]).toMatchObject({ type: "call", name: "load", await: true, output: { name: "result", type: "string" }, onError: [{ type: "snackbar" }], args: [{ type: "value", value: "" }] });
    // Turning off "wait" drops the error branch (it needs an awaited call).
    fireEvent.click(d.getByLabelText("Flow step 1 wait for the result"));
    expect((steps("s-btn", "onPressed")[0] as { onError?: unknown }).onError).toBeUndefined();
  });
});

describe("flow editor accessibility", () => {
  it("every control of a rich flow has an accessible name", () => {
    const v = (name: string) => ({ type: "variable" as const, variableId: idOf(name) });
    act(() =>
      void store().run((d) =>
        setNodeProp(d, "s-btn", "onPressed", {
          type: "flow",
          steps: [
            { type: "call", name: "load", args: [v("count"), { type: "value", value: "x" }], output: { name: "total", type: "int" }, await: true, onError: [{ type: "snackbar", message: "no" }] },
            { type: "if", condition: { type: "and", items: [{ type: "compare", left: { type: "output", name: "total" }, op: "gt", right: { type: "value", value: 1 } }, { type: "not", item: { type: "compare", left: v("agree"), op: "eq", right: { type: "value", value: true } } }] }, then: [{ type: "update", variableId: idOf("count"), op: "increment", value: { type: "value", value: 1 } }, { type: "navigate", screenId: "scr_details", mode: "push" }], else: [{ type: "wait", ms: 10 }, { type: "back" }, { type: "terminate" }] },
          ],
        }),
      ),
    );
    act(() => store().select("s-btn"));
    const { container } = render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Edit On press flow"));
    const controls = container.querySelectorAll<HTMLElement>("dialog button, dialog input, dialog select, dialog textarea");
    const unnamed: string[] = [];
    for (const el of controls) {
      const labels = (el as HTMLInputElement).labels ? Array.from((el as HTMLInputElement).labels ?? []).map((l) => l.textContent?.trim()).join("") : "";
      const name = el.getAttribute("aria-label")?.trim() || labels || el.textContent?.trim();
      if (!name) unnamed.push(`${el.tagName.toLowerCase()} ${el.className.toString().slice(0, 40)}`);
    }
    expect(controls.length).toBeGreaterThan(30);
    expect(unnamed).toEqual([]);
  });
});
