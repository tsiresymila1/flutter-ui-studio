// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addPropRule, addVariable, insertNode, setNodeVisibility } from "@/core/commands";
import { createSampleProject, createWidgetNode, locateNodeInProject, variablesOf, type WidgetNode } from "@/core/document";
import { InspectorPanel } from "@/features/inspector/InspectorPanel";
import { WidgetTree } from "@/features/widget-tree/WidgetTree";
import { useEditorStore } from "./store";

beforeAll(() => {
  class RO {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= RO;
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

const store = () => useEditorStore.getState();
const doc = () => store().history.present;
const node = (id: string): WidgetNode => locateNodeInProject(doc(), id)?.node as WidgetNode;
const idOf = (name: string) => variablesOf(doc()).find((v) => v.name === name)?.id ?? "";

function pick(trigger: HTMLElement, option: string | RegExp) {
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("option", { name: option }));
}

beforeEach(() => {
  act(() => store().loadProject(createSampleProject()));
  act(() => void store().run((d) => addVariable(d, { name: "loggedIn", type: "bool", initial: false })));
  act(() => void store().run((d) => addVariable(d, { name: "count", type: "int", initial: 0 })));
});
afterEach(cleanup);

describe("Visibility section", () => {
  it("sets a condition, changes the else mode with a Radix select, and clears it", () => {
    act(() => store().select("node-title"));
    render(<InspectorPanel />);
    expect(document.querySelectorAll("select")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Show only when a condition holds" }));
    expect(node("node-title").visibleWhen).toMatchObject({ else: "remove", when: { type: "compare", left: { type: "variable", variableId: idOf("loggedIn") }, op: "eq", right: { type: "value", value: true } } });
    // Otherwise: keep the space
    pick(screen.getByRole("combobox", { name: "Otherwise" }), "Hide it, keep the space");
    expect(node("node-title").visibleWhen?.else).toBe("keepSpace");
    // Edit the condition with the same editor as the flows
    pick(screen.getByRole("combobox", { name: "Visible when left variable" }), "count");
    expect(node("node-title").visibleWhen?.when).toMatchObject({ left: { variableId: idOf("count") } });
    fireEvent.click(screen.getByRole("button", { name: "Always show this widget" }));
    expect(node("node-title").visibleWhen).toBeUndefined();
  });

  it("is disabled, with the reason, until there is a variable to compare", () => {
    act(() => void store().run((d) => ({ ok: true as const, doc: { ...d, state: { variables: [] } }, meta: { label: "x" } })));
    act(() => store().select("node-title"));
    render(<InspectorPanel />);
    const button = screen.getByRole("button", { name: "Show only when a condition holds" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.title).toMatch(/Add a variable/);
  });

  it("offers only Remove for a widget that must stay a direct child of its parent", () => {
    act(() => void store().run((d) => insertNode(d, { parentId: "node-row", node: createWidgetNode("Expanded") as WidgetNode })));
    const expandedId = node("node-row").children.find((c) => c.type === "Expanded")?.id ?? "";
    act(() => store().select(expandedId));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Show only when a condition holds" }));
    const trigger = screen.getByRole("combobox", { name: /Otherwise|Remove it/ });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
    fireEvent.click(trigger);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Remove it"]);
  });
});

describe("conditional values (rules) on property fields", () => {
  it("adds a rule from the when… button, edits its value and reorders/removes it", () => {
    act(() => store().select("node-title"));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Conditional values for Content" }));
    const group = screen.getByRole("group", { name: "Content rules" });
    expect(within(group).getByText(/No rules/)).toBeTruthy();
    fireEvent.click(within(group).getByRole("button", { name: "Add rule for Content" }));
    expect((node("node-title") as { propRules?: Record<string, { value: unknown }[]> }).propRules?.text).toHaveLength(1);
    expect((node("node-title") as { propRules?: Record<string, { value: unknown }[]> }).propRules?.text[0].value).toBe("Welcome");
    const value = within(group).getByLabelText("Content rule 1 value") as HTMLInputElement;
    fireEvent.change(value, { target: { value: "Welcome back" } });
    expect((node("node-title") as { propRules?: Record<string, { value: unknown }[]> }).propRules?.text[0].value).toBe("Welcome back");
    fireEvent.click(within(group).getByRole("button", { name: "Add rule for Content" }));
    fireEvent.click(within(group).getByRole("button", { name: "Move rule 2 up" }));
    expect((node("node-title") as { propRules?: Record<string, { value: unknown }[]> }).propRules?.text.map((r) => r.value)).toEqual(["Welcome", "Welcome back"]);
    fireEvent.click(within(group).getByRole("button", { name: "Remove rule 1" }));
    fireEvent.click(within(group).getByRole("button", { name: "Remove rule 1" }));
    expect((node("node-title") as { propRules?: unknown }).propRules).toBeUndefined();
    expect(screen.getByRole("button", { name: "Conditional values for Content" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("only offers rules on text, number, yes/no, color and size props (not on actions)", () => {
    act(() => store().select("node-btn"));
    render(<InspectorPanel />);
    expect(screen.getByRole("button", { name: "Conditional values for Label" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Conditional values for Enabled" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conditional values for On press" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Conditional values for Variant" })).toBeNull();
  });
});

describe("Layers panel", () => {
  it("shows an icon on conditional widgets only", () => {
    act(() => void store().run((d) => setNodeVisibility(d, "node-title", { when: { type: "compare", left: { type: "variable", variableId: idOf("loggedIn") }, op: "eq", right: { type: "value", value: true } }, else: "remove" })));
    act(() => void store().run((d) => addPropRule(d, "node-btn", "label", { when: { type: "compare", left: { type: "variable", variableId: idOf("count") }, op: "gt", right: { type: "value", value: 1 } }, value: "More" })));
    render(<WidgetTree />);
    expect(screen.getByTestId("conditional-node-title")).toBeTruthy();
    expect(screen.getByTestId("conditional-node-btn")).toBeTruthy();
    expect(screen.queryByTestId("conditional-node-row")).toBeNull();
    expect(screen.getByTestId("layer-node-title").getAttribute("aria-label")).toMatch(/conditional/);
  });
});
