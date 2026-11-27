// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addCustomWidget, addVariable, createComponentFromNode, createCustomWidgetNode, exposeComponentProp, insertNode } from "@/core/commands";
import { WIDGET_TYPES, controlTakesRules, createSampleProject, createWidgetNode, customWidgetsOf, getWidgetDefinition, type WidgetNode, type WidgetType } from "@/core/document";
import { useEditorStore } from "@/features/editor/store";
import { InspectorPanel } from "./InspectorPanel";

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

beforeEach(() => {
  act(() => store().loadProject(createSampleProject()));
  act(() => void store().run((d) => addVariable(d, { name: "flag", type: "bool", initial: false })));
});
afterEach(cleanup);

/** Puts a widget of `type` on the sample screen (inside a Stack/Column when it needs a parent) and selects it. */
function selectNew(type: WidgetType): string {
  const parentType = getWidgetDefinition(type).allowedParents?.find((p) => p !== "Row" && p !== "Column");
  let parentId = store().history.present.screens[0].root.id;
  if (parentType) {
    const parent = createWidgetNode(parentType) as WidgetNode;
    act(() => void store().run((d) => insertNode(d, { parentId, node: parent })));
    parentId = parent.id;
  }
  const node = createWidgetNode(type) as WidgetNode;
  act(() => void store().run((d) => insertNode(d, { parentId, node })));
  act(() => store().select(node.id));
  return node.id;
}

describe("every widget's inspector (generic over the registry)", () => {
  const types = WIDGET_TYPES.filter((t) => t !== "SlotContent" && t !== "ComponentInstance" && t !== "CustomWidget");

  it.each(types)("%s: a Visible row, and a conditional-value button on every property row that is a plain value", (type) => {
    selectNew(type);
    render(<InspectorPanel />);
    expect(screen.getByRole("combobox", { name: "widget visible" }), "Visible row").toBeTruthy();
    for (const d of getWidgetDefinition(type).properties) {
      const buttons = screen.queryAllByRole("button", { name: `Conditional values for ${d.label}` });
      if (controlTakesRules(d.control)) expect(buttons.length, `${type}.${d.path} (${d.label})`).toBeGreaterThan(0);
      else expect(buttons.length, `${type}.${d.path} (${d.label}) is not a plain value`).toBe(0);
    }
  });

  it("every one of them opens the same panel: Fixed value / Conditional", () => {
    selectNew("Container");
    render(<InspectorPanel />);
    for (const label of ["Width", "Padding", "Alignment", "Background", "Radius"]) {
      fireEvent.click(screen.getByRole("button", { name: `Conditional values for ${label}` }));
      const group = screen.getByRole("group", { name: `${label} rules` });
      expect(within(group).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Fixed value", "Conditional"]);
    }
  });

  it("puts the branch button on the parts of a padding, a radius and the fields of a border", () => {
    const id = selectNew("Container");
    act(() => void store().run((d) => ({ ...insertNode(d, { parentId: id, node: createWidgetNode("Text") as WidgetNode }) })));
    act(() => store().select(id));
    render(<InspectorPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Set Padding" }));
    for (const side of ["top", "right", "bottom", "left"]) expect(screen.getByRole("button", { name: `Conditional values for Padding ${side}` })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Set Border" }));
    expect(screen.getByRole("button", { name: "Conditional values for Border Width" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Conditional values for Border Color" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Conditional values for Padding top" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Padding top rules" })).getByRole("radio", { name: "Padding top: conditional" }));
    const rules = store().history.present.screens[0].root.children.flatMap((c) => [c, ...c.children]).find((n) => n.id === id)?.propRules;
    expect(Object.keys(rules ?? {})).toEqual(["padding.top"]);
  });
});

describe("component instances and custom widgets", () => {
  it("a component instance's parameter has the branch button and the Visible row", () => {
    const text = createWidgetNode("Text") as WidgetNode;
    act(() => void store().run((d) => insertNode(d, { parentId: d.screens[0].root.id, node: text })));
    act(() => void store().run((d) => createComponentFromNode(d, text.id, "Greeting")));
    const component = store().history.present.components.at(-1);
    if (!component) throw new Error("no component");
    act(() => void store().run((d) => exposeComponentProp(d, component.id, { nodeId: component.root.id, prop: "text" })));
    const instance = store().history.present.screens[0].root.children.find((n) => n.type === "ComponentInstance");
    if (!instance) throw new Error("no instance");
    act(() => store().select(instance.id));
    render(<InspectorPanel />);
    expect(screen.getByRole("combobox", { name: "widget visible" })).toBeTruthy();
    const label = store().history.present.components.at(-1)?.exposedProps[0].label ?? "";
    fireEvent.click(screen.getByRole("button", { name: `Conditional values for ${label}` }));
    fireEvent.click(screen.getByRole("radio", { name: `${label}: conditional` }));
    const rules = store().history.present.screens[0].root.children.find((n) => n.id === instance.id)?.propRules;
    expect(Object.keys(rules ?? {})).toHaveLength(1);
  });

  it("a custom widget's props have the branch button and the Visible row", () => {
    act(() => void store().run((d) => addCustomWidget(d, { name: "Pill", props: [{ key: "title", type: "string", default: "x" }, { key: "active", type: "bool" }] })));
    const def = customWidgetsOf(store().history.present)[0];
    const node = createCustomWidgetNode(def);
    act(() => void store().run((d) => insertNode(d, { parentId: d.screens[0].root.id, node })));
    act(() => store().select(node.id));
    render(<InspectorPanel />);
    expect(screen.getByRole("combobox", { name: "widget visible" })).toBeTruthy();
    for (const key of ["title", "active"]) expect(screen.getByRole("button", { name: `Conditional values for ${key}` })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Conditional values for title" }));
    fireEvent.click(screen.getByRole("radio", { name: "title: conditional" }));
    const placed = store().history.present.screens[0].root.children.find((n) => n.id === node.id);
    expect(placed?.propRules?.title[0].value).toBe("x");
  });
});
