// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addPropRule, addVariable, createComponentFromNode, insertNode, setNodeVisibility } from "@/core/commands";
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

describe("Visible row", () => {
  it("is an explicit row: Always or When…, with the condition written out, the else mode and the same builder as flows", () => {
    act(() => store().select("node-title"));
    render(<InspectorPanel />);
    expect(document.querySelectorAll("select")).toHaveLength(0);
    const row = screen.getByTestId("visible-row-widget");
    expect(within(row).getByText("Visible")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "widget visible" }).textContent).toBe("Always");
    pick(screen.getByRole("combobox", { name: "widget visible" }), /^When…/);
    expect(node("node-title").visibleWhen).toMatchObject({ else: "remove", when: { type: "compare", left: { type: "variable", variableId: idOf("loggedIn") }, op: "eq", right: { type: "value", value: true } } });
    expect(screen.getByTestId("visible-summary").textContent).toBe("Shown when loggedIn is true");
    // Otherwise: keep the space
    pick(screen.getByRole("combobox", { name: "widget otherwise" }), "Hide it, keep the space");
    expect(node("node-title").visibleWhen?.else).toBe("keepSpace");
    // Edit the condition with the same editor as the flows
    pick(screen.getByRole("combobox", { name: "widget visible when left variable" }), "count");
    expect(node("node-title").visibleWhen?.when).toMatchObject({ left: { variableId: idOf("count") } });
    pick(screen.getByRole("combobox", { name: "widget visible" }), "Always");
    expect(node("node-title").visibleWhen).toBeUndefined();
    expect(screen.getByRole("combobox", { name: "widget visible" }).textContent).toBe("Always");
  });

  it("adds and removes else-if branches on a visibility condition", () => {
    act(() => void store().run((d) => setNodeVisibility(d, "node-title", { when: { type: "compare", left: { type: "variable", variableId: idOf("loggedIn") }, op: "eq", right: { type: "value", value: true } }, else: "remove" })));
    act(() => store().select("node-title"));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Add widget else if"));
    expect(node("node-title").visibleWhen?.elseIf).toHaveLength(1);
    expect(screen.getByText("Else if 1")).toBeTruthy();
    expect(screen.getByTestId("visible-summary").textContent).toContain("or when");
    fireEvent.click(screen.getByLabelText("Remove widget else if 1"));
    expect(node("node-title").visibleWhen?.elseIf).toBeUndefined();
  });

  it("is disabled, with the reason, until there is a variable to compare", () => {
    act(() => void store().run((d) => ({ ok: true as const, doc: { ...d, state: { variables: [] } }, meta: { label: "x" } })));
    act(() => store().select("node-title"));
    render(<InspectorPanel />);
    expect((screen.getByRole("combobox", { name: "widget visible" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Add a variable in the State tab/)).toBeTruthy();
  });

  it("offers only Remove for a widget that must stay a direct child of its parent", () => {
    act(() => void store().run((d) => insertNode(d, { parentId: "node-row", node: createWidgetNode("Expanded") as WidgetNode })));
    const expandedId = node("node-row").children.find((c) => c.type === "Expanded")?.id ?? "";
    act(() => store().select(expandedId));
    render(<InspectorPanel />);
    pick(screen.getByRole("combobox", { name: "widget visible" }), /^When…/);
    const trigger = screen.getByRole("combobox", { name: "widget otherwise" });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
    fireEvent.click(trigger);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Remove it"]);
  });

  it("is on every kind of selection: widgets, component instances and custom widgets", () => {
    act(() => store().select("node-btn"));
    const first = render(<InspectorPanel />);
    expect(screen.getByRole("combobox", { name: "widget visible" })).toBeTruthy();
    first.unmount();
    act(() => void store().run((d) => createComponentFromNode(d, "node-title")));
    const instanceId = doc().screens[0].root.children.flatMap(function find(n: WidgetNode): WidgetNode[] { return [n, ...n.children.flatMap(find)]; }).find((n) => n.type === "ComponentInstance")?.id ?? "";
    act(() => store().select(instanceId));
    render(<InspectorPanel />);
    expect(screen.getByRole("combobox", { name: "widget visible" })).toBeTruthy();
  });
});

describe("conditional values (rules) on property fields", () => {
  it("offers a fixed value or conditional rules: adds a rule from the branch button, edits its value, reorders and removes it", () => {
    act(() => store().select("node-title"));
    render(<InspectorPanel />);
    const button = screen.getByRole("button", { name: "Conditional values for Content" });
    expect(button.textContent).toBe("");
    fireEvent.click(button);
    const group = screen.getByRole("group", { name: "Content rules" });
    expect(within(group).getByRole("radio", { name: "Content: fixed value" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(group).getByRole("radio", { name: "Content: conditional" }));
    const rules = () => (node("node-title") as { propRules?: Record<string, { value: unknown }[]> }).propRules?.text;
    expect(rules()).toHaveLength(1);
    expect(rules()?.[0].value).toBe("Welcome");
    // The compact button now carries the rule count.
    expect(screen.getByRole("button", { name: "Conditional values for Content" }).textContent).toBe("1");
    const value = within(group).getByLabelText("Content rule 1 value") as HTMLInputElement;
    fireEvent.change(value, { target: { value: "Welcome back" } });
    expect(rules()?.[0].value).toBe("Welcome back");
    fireEvent.click(within(group).getByRole("button", { name: "Add rule for Content" }));
    fireEvent.click(within(group).getByRole("button", { name: "Move rule 2 up" }));
    expect(rules()?.map((r) => r.value)).toEqual(["Welcome", "Welcome back"]);
    fireEvent.click(within(group).getByRole("button", { name: "Remove rule 1" }));
    fireEvent.click(within(group).getByRole("button", { name: "Remove rule 1" }));
    expect((node("node-title") as { propRules?: unknown }).propRules).toBeUndefined();
    expect(screen.getByRole("button", { name: "Conditional values for Content" }).getAttribute("aria-expanded")).toBe("true");
    // Back to Fixed value in one click when rules exist.
    fireEvent.click(within(screen.getByRole("group", { name: "Content rules" })).getByRole("radio", { name: "Content: conditional" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Content rules" })).getByRole("radio", { name: "Content: fixed value" }));
    expect((node("node-title") as { propRules?: unknown }).propRules).toBeUndefined();
  });

  it("works on a property that is not set: the rule starts from the initial value and the default is Flutter's", () => {
    act(() => store().select("node-title"));
    render(<InspectorPanel />);
    expect(screen.getByRole("button", { name: "Set Font size" })).toBeTruthy(); // not set
    fireEvent.click(screen.getByRole("button", { name: "Conditional values for Font size" }));
    const group = screen.getByRole("group", { name: "Font size rules" });
    fireEvent.click(within(group).getByRole("radio", { name: "Font size: conditional" }));
    const rules = (node("node-title") as { propRules?: Record<string, { value: unknown }[]> }).propRules?.["style.fontSize"];
    expect(rules?.[0].value).toBe(14);
    expect(within(group).getByText(/Otherwise: not set/)).toBeTruthy();
    expect((node("node-title") as { props: { style?: { fontSize?: number } } }).props.style?.fontSize).toBeUndefined();
  });

  it("is on enum, icon and nested object fields too, but not on actions", () => {
    act(() => store().select("node-btn"));
    render(<InspectorPanel />);
    for (const name of ["Label", "Enabled", "Variant", "Icon", "Background", "Padding", "Weight"]) expect(screen.getByRole("button", { name: `Conditional values for ${name}` }), name).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conditional values for On press" })).toBeNull();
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
