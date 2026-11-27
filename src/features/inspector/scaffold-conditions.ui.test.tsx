// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addVariable, setScaffoldPart, setScaffoldVisibility } from "@/core/commands";
import { createSampleProject, getConditionOf, type ScaffoldConditionTarget } from "@/core/document";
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
const scaffold = () => store().history.present.screens[0].scaffold;
const part = (name: Parameters<typeof setScaffoldPart>[2], value: unknown) => act(() => void store().run((d) => setScaffoldPart(d, d.screens[0].id, name, value)));
const has = (target: ScaffoldConditionTarget) => getConditionOf(scaffold(), target) !== undefined;

beforeEach(() => {
  act(() => store().loadProject(createSampleProject()));
  act(() => void store().run((d) => addVariable(d, { name: "admin", type: "bool", initial: false })));
  act(() => store().select(null));
  part("appBar", { title: "Home", centerTitle: false, automaticallyImplyLeading: true, actions: [{ icon: "search" }, { icon: "settings" }], tabs: [{ label: "A" }, { label: "B" }] });
  part("drawer", { title: "Menu", items: [{ icon: "home", label: "Home" }, { icon: "star", label: "Admin" }] });
  part("fab", { icon: "add", location: "endFloat" });
  part("bottomNav", { selectedIndex: 0, items: [{ icon: "home", label: "One" }, { icon: "search", label: "Two" }, { icon: "star", label: "Three" }] });
});
afterEach(cleanup);

const open = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("conditions on the screen chrome (Screen inspector)", () => {
  it("puts a condition on a whole part: compact branch button, the shared editor, a badge, and Always show", () => {
    render(<InspectorPanel />);
    expect(screen.queryByTestId("conditions-fab")).toBeNull();
    open("Conditions for floating action button");
    expect(screen.queryByRole("combobox", { name: /Otherwise/ })).toBeNull(); // nothing to keep the space of
    fireEvent.click(screen.getByRole("button", { name: "Show floating action button only when a condition holds" }));
    expect(has({ part: "fab" })).toBe(true);
    expect(getConditionOf(scaffold(), { part: "fab" })?.else).toBe("remove");
    expect(screen.getByTestId("conditions-fab").textContent).toBe("1");
    expect(screen.getByRole("button", { name: "Conditions for floating action button" }).getAttribute("aria-expanded")).toBe("true");
    // The same condition builder as for widgets.
    expect(screen.getByRole("combobox", { name: "floating action button visible when left variable" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Always show floating action button" }));
    expect(has({ part: "fab" })).toBe(false);
    expect(screen.queryByTestId("conditions-fab")).toBeNull();
  });

  it.each([
    ["app bar", { part: "appBar" }],
    ["drawer", { part: "drawer" }],
    ["bottom navigation", { part: "bottomNav" }],
  ] as [string, ScaffoldConditionTarget][])("covers the whole %s", (label, target) => {
    render(<InspectorPanel />);
    open(`Conditions for ${label}`);
    fireEvent.click(screen.getByRole("button", { name: `Show ${label} only when a condition holds` }));
    expect(has(target)).toBe(true);
  });

  it.each([
    ["app bar title", { part: "appBar", slot: "title" }],
    ["app bar back/menu button", { part: "appBar", slot: "leading" }],
    ["drawer header", { part: "drawer", slot: "header" }],
  ] as [string, ScaffoldConditionTarget][])("covers the %s", (label, target) => {
    render(<InspectorPanel />);
    open(`Conditions for ${label}`);
    fireEvent.click(screen.getByRole("button", { name: `Show ${label} only when a condition holds` }));
    expect(has(target)).toBe(true);
  });

  it.each([
    ["app bar action 2", { part: "appBar", list: "actions", index: 1 }],
    ["app bar tab 1", { part: "appBar", list: "tabs", index: 0 }],
    ["drawer item 2", { part: "drawer", list: "items", index: 1 }],
    ["bottom navigation item 3", { part: "bottomNav", list: "items", index: 2 }],
  ] as [string, ScaffoldConditionTarget][])("has a branch button on each item row: %s", (label, target) => {
    render(<InspectorPanel />);
    open(`Conditions for ${label}`);
    fireEvent.click(screen.getByRole("button", { name: `Show ${label} only when a condition holds` }));
    expect(has(target)).toBe(true);
    // Only that item has it, and the section badge counts it.
    expect(has({ ...target, index: 0 === target.index ? 1 : 0 } as ScaffoldConditionTarget)).toBe(false);
    expect(screen.getByTestId(`conditions-${target.part}`).textContent).toBe("1");
    expect(screen.getByRole("button", { name: `Conditions for ${label}` }).getAttribute("aria-expanded")).toBe("true");
  });

  it("shows the badge on a section loaded with conditions and surfaces a rejected edit", () => {
    act(() => void store().run((d) => setScaffoldVisibility(d, d.screens[0].id, { part: "bottomNav", list: "items", index: 2 }, { when: { type: "compare", left: { type: "variable", variableId: d.state?.variables[0].id ?? "" }, op: "eq", right: { type: "value", value: true } }, else: "remove" })));
    render(<InspectorPanel />);
    expect(screen.getByTestId("conditions-bottomNav").textContent).toBe("1");
    const section = screen.getByRole("region", { name: "Bottom navigation" });
    // The navigation bar needs 2 destinations that are always there: a second condition among 3 items is refused with a reason.
    fireEvent.click(within(section).getByRole("button", { name: "Conditions for bottom navigation item 2" }));
    fireEvent.click(within(section).getByRole("button", { name: "Show bottom navigation item 2 only when a condition holds" }));
    expect(has({ part: "bottomNav", list: "items", index: 1 })).toBe(false);
    expect(within(section).getByRole("alert").textContent).toMatch(/at least 2/);
  });

  it("is disabled, with the reason shown, until there is a variable", () => {
    act(() => void store().run((d) => ({ ok: true as const, doc: { ...d, state: { variables: [] } }, meta: { label: "x" } })));
    render(<InspectorPanel />);
    open("Conditions for floating action button");
    const button = screen.getByRole("button", { name: "Show floating action button only when a condition holds" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getAllByText(/Add a variable in the State tab first/).length).toBeGreaterThan(0);
  });
});
