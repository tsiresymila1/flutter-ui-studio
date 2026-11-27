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

function pick(trigger: HTMLElement, option: string | RegExp) {
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("option", { name: option }));
}
/** Chooses "When…" in the Visible row named `${subject} visible`. */
const when = (subject: string) => pick(screen.getByRole("combobox", { name: `${subject} visible` }), /^When…/);

describe("Visible row on the screen chrome (Screen inspector)", () => {
  it("is an explicit row on a whole part: Always, or When… with the shared builder and a badge", () => {
    render(<InspectorPanel />);
    expect(screen.queryByTestId("conditions-fab")).toBeNull();
    const section = screen.getByRole("region", { name: "Floating action button" });
    expect(within(section).getByText("Visible")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "floating action button visible" }).textContent).toBe("Always");
    expect(screen.queryByRole("combobox", { name: /Otherwise/ })).toBeNull(); // nothing to keep the space of
    when("floating action button");
    expect(has({ part: "fab" })).toBe(true);
    expect(getConditionOf(scaffold(), { part: "fab" })?.else).toBe("remove");
    expect(screen.getByTestId("conditions-fab").textContent).toBe("1");
    expect(screen.getByTestId("visible-summary").textContent).toBe("Shown only when admin is true");
    // The same condition builder as for widgets.
    expect(screen.getByRole("combobox", { name: "floating action button visible when left variable" })).toBeTruthy();
    pick(screen.getByRole("combobox", { name: "floating action button visible" }), "Always");
    expect(has({ part: "fab" })).toBe(false);
    expect(screen.queryByTestId("conditions-fab")).toBeNull();
  });

  it.each([
    ["app bar", { part: "appBar" }],
    ["drawer", { part: "drawer" }],
    ["bottom navigation", { part: "bottomNav" }],
  ] as [string, ScaffoldConditionTarget][])("covers the whole %s", (label, target) => {
    render(<InspectorPanel />);
    when(label);
    expect(has(target)).toBe(true);
  });

  it.each([
    ["app bar title", { part: "appBar", slot: "title" }],
    ["app bar back/menu button", { part: "appBar", slot: "leading" }],
    ["drawer header", { part: "drawer", slot: "header" }],
  ] as [string, ScaffoldConditionTarget][])("covers the %s", (label, target) => {
    render(<InspectorPanel />);
    when(label);
    expect(has(target)).toBe(true);
  });

  it.each([
    ["app bar action 2", { part: "appBar", list: "actions", index: 1 }],
    ["app bar tab 1", { part: "appBar", list: "tabs", index: 0 }],
    ["drawer item 2", { part: "drawer", list: "items", index: 1 }],
    ["bottom navigation item 3", { part: "bottomNav", list: "items", index: 2 }],
  ] as [string, ScaffoldConditionTarget][])("has a Visible row in each item card: %s", (label, target) => {
    render(<InspectorPanel />);
    when(label);
    expect(has(target)).toBe(true);
    // Only that item has it, and the section badge counts it.
    expect(has({ ...target, index: 0 === target.index ? 1 : 0 } as ScaffoldConditionTarget)).toBe(false);
    expect(screen.getByTestId(`conditions-${target.part}`).textContent).toBe("1");
  });

  it("shows the badge on a section loaded with conditions and surfaces a rejected edit", () => {
    act(() => void store().run((d) => setScaffoldVisibility(d, d.screens[0].id, { part: "bottomNav", list: "items", index: 2 }, { when: { type: "compare", left: { type: "variable", variableId: d.state?.variables[0].id ?? "" }, op: "eq", right: { type: "value", value: true } }, else: "remove" })));
    render(<InspectorPanel />);
    expect(screen.getByTestId("conditions-bottomNav").textContent).toBe("1");
    const section = screen.getByRole("region", { name: "Bottom navigation" });
    // The navigation bar needs 2 destinations that are always there: a second condition among 3 items is refused with a reason.
    pick(within(section).getByRole("combobox", { name: "bottom navigation item 2 visible" }), /^When…/);
    expect(has({ part: "bottomNav", list: "items", index: 1 })).toBe(false);
    expect(within(section).getByRole("alert").textContent).toMatch(/at least 2/);
  });

  it("is disabled, with the reason shown, until there is a variable", () => {
    act(() => void store().run((d) => ({ ok: true as const, doc: { ...d, state: { variables: [] } }, meta: { label: "x" } })));
    render(<InspectorPanel />);
    expect((screen.getByRole("combobox", { name: "floating action button visible" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByText(/Add a variable in the State tab first/).length).toBeGreaterThan(0);
  });
});

describe("conditional values on every field of the screen chrome (Screen inspector)", () => {
  const rules = () => scaffold()?.propRules ?? {};

  it("has the same compact branch button on item fields (an app bar action's icon color) and adds a rule without a static value", () => {
    render(<InspectorPanel />);
    const section = screen.getByRole("region", { name: "App bar" });
    // The inspector's own screenshot case: Icon, Icon color, Icon size, Tooltip of an action each have it; On press does not.
    for (const field of ["Icon", "Icon color", "Icon size", "Tooltip"]) expect(within(section).getAllByRole("button", { name: new RegExp(`^Conditional values for App bar Actions 1 ${field}$`) }).length, field).toBe(1);
    expect(within(section).queryByRole("button", { name: /Conditional values for App bar Actions 1 On press/ })).toBeNull();
    fireEvent.click(within(section).getByRole("button", { name: "Conditional values for App bar Actions 1 Icon color" }));
    const group = within(section).getByRole("group", { name: "App bar Actions 1 Icon color rules" });
    fireEvent.click(within(group).getByRole("radio", { name: "App bar Actions 1 Icon color: conditional" }));
    expect(Object.keys(rules())).toEqual(["appBar.actions.0.color"]);
    expect(rules()["appBar.actions.0.color"][0].value).toEqual({ hex: "#1C1B1F" });
    expect(scaffold()?.appBar?.actions[0]).not.toHaveProperty("color"); // the static value stays unset
    expect(within(group).getByText(/Otherwise: not set/)).toBeTruthy();
    expect(within(section).getByRole("button", { name: "Conditional values for App bar Actions 1 Icon color" }).textContent).toBe("1");
  });

  it("covers the title, flags, enums and icon pickers of a part, and the page background", () => {
    render(<InspectorPanel />);
    const appBar = screen.getByRole("region", { name: "App bar" });
    for (const name of ["App bar Title", "App bar Center title", "App bar Back / menu button", "App bar Elevation", "App bar Background"]) expect(within(appBar).getByRole("button", { name: `Conditional values for ${name}` }), name).toBeTruthy();
    const fab = screen.getByRole("region", { name: "Floating action button" });
    for (const name of ["Floating action button Icon", "Floating action button Location", "Floating action button Label"]) expect(within(fab).getByRole("button", { name: `Conditional values for ${name}` }), name).toBeTruthy();
    expect(screen.getByRole("button", { name: "Conditional values for Page background" })).toBeTruthy();
    const nav = screen.getByRole("region", { name: "Bottom navigation" });
    expect(within(nav).getByRole("button", { name: "Conditional values for Bottom navigation Items 3 Label" })).toBeTruthy();
  });

  it("edits a rule's value with the field's own control (an icon picker button, a text field)", () => {
    render(<InspectorPanel />);
    const drawer = screen.getByRole("region", { name: "Drawer" });
    fireEvent.click(within(drawer).getByRole("button", { name: "Conditional values for Drawer Items 1 Label" }));
    const group = within(drawer).getByRole("group", { name: "Drawer Items 1 Label rules" });
    fireEvent.click(within(group).getByRole("radio", { name: "Drawer Items 1 Label: conditional" }));
    fireEvent.change(within(group).getByLabelText("Drawer Items 1 Label rule 1 value"), { target: { value: "Dashboard" } });
    expect(rules()["drawer.items.0.label"][0].value).toBe("Dashboard");
    expect(scaffold()?.drawer?.items[0].label).toBe("Home");
  });
});
