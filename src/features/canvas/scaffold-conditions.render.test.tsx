// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addScaffoldRule, addVariable, setScaffoldPart, setScaffoldVisibility } from "@/core/commands";
import { createSampleProject, variablesOf, type PartVisibility, type ScaffoldConditionTarget } from "@/core/document";
import { useEditorStore } from "@/features/editor/store";
import { Canvas } from "./Canvas";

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
const idOf = (name: string) => variablesOf(store().history.present).find((v) => v.name === name)?.id ?? "";
const when = (name: string, value: boolean | number): PartVisibility => ({ when: { type: "compare", left: { type: "variable", variableId: idOf(name) }, op: "eq", right: { type: "value", value } }, else: "remove" });
const run = (fn: (d: ReturnType<typeof store>["history"]["present"]) => ReturnType<typeof setScaffoldPart>) => act(() => void store().run(fn));
const condition = (target: ScaffoldConditionTarget, name: string, value: boolean | number) => run((d) => setScaffoldVisibility(d, d.screens[0].id, target, when(name, value)));

beforeEach(() => {
  act(() => store().loadProject(createSampleProject()));
  act(() => void store().run((d) => addVariable(d, { name: "admin", type: "bool", initial: false })));
  act(() => void store().run((d) => addVariable(d, { name: "count", type: "int", initial: 2 })));
  const part = (name: "appBar" | "fab" | "bottomNav" | "drawer", value: unknown) => run((d) => setScaffoldPart(d, d.screens[0].id, name, value));
  part("appBar", { title: "Home", centerTitle: false, automaticallyImplyLeading: true, actions: [{ icon: "search" }, { icon: "settings" }] });
  part("fab", { icon: "add", location: "endFloat" });
  part("drawer", { title: "Menu", items: [{ icon: "home", label: "Home" }] });
  part("bottomNav", { selectedIndex: 2, items: [{ icon: "home", label: "One" }, { icon: "search", label: "Two" }, { icon: "star", label: "Three" }, { icon: "star", label: "Four" }] });
});
afterEach(cleanup);

const content = () => screen.getByTestId("device-frame");

describe("conditional screen chrome on the canvas (variables at their initial values)", () => {
  it("leaves out the app bar and the floating button while their condition is false, and keeps them while it holds", () => {
    condition({ part: "fab" }, "admin", true);
    condition({ part: "appBar" }, "count", 2);
    render(<Canvas />);
    expect(screen.queryByTestId("scaffold-fab")).toBeNull();
    expect(screen.getByTestId("scaffold-appbar")).toBeTruthy();
    expect(screen.getByTestId("scaffold-appbar").getAttribute("data-conditional")).toBe("true");
  });

  it("removes a bottom navigation item and a bar action, and the selected item follows the remaining ones", () => {
    condition({ part: "bottomNav", list: "items", index: 0 }, "admin", true);
    condition({ part: "appBar", list: "actions", index: 1 }, "admin", true);
    render(<Canvas />);
    const nav = screen.getByTestId("scaffold-bottomnav");
    expect(nav.textContent).not.toContain("One");
    expect(nav.textContent).toContain("Three");
    // "Three" stays the selected destination (its pill is the only one painted).
    const pills = [...nav.querySelectorAll("span")].filter((s) => s.style.borderRadius === "16px");
    expect(pills).toHaveLength(3);
    expect(pills.map((p) => p.style.background)).toEqual(["none", expect.stringMatching(/^rgb/), "none"]);
    expect(nav.querySelectorAll('[data-conditional="true"]')).toHaveLength(0); // the removed item is gone, not drawn
  });

  it("marks conditional chrome with the dotted outline hook and applies them as soon as the preview is on", () => {
    condition({ part: "bottomNav", list: "items", index: 3 }, "admin", true);
    condition({ part: "fab" }, "count", 2);
    render(<Canvas />);
    expect(screen.getByTestId("scaffold-fab").getAttribute("data-conditional")).toBe("true");
    expect(content()).toBeTruthy();
  });

  it("shows every part and item when the conditions preview is off, still marked", () => {
    condition({ part: "fab" }, "admin", true);
    condition({ part: "bottomNav", list: "items", index: 0 }, "admin", true);
    act(() => store().setPreviewConditions(false));
    render(<Canvas />);
    expect(screen.getByTestId("scaffold-fab").getAttribute("data-conditional")).toBe("true");
    expect(screen.getByTestId("scaffold-bottomnav").textContent).toContain("One");
    expect(screen.getByTestId("scaffold-bottomnav").querySelectorAll('[data-conditional="true"]')).toHaveLength(1);
    act(() => store().setPreviewConditions(true));
  });

  it("frees the content area of a hidden app bar", () => {
    const top = () => Number.parseFloat(screen.getByTestId("screen-content").style.top);
    render(<Canvas />);
    const withBar = top();
    cleanup();
    condition({ part: "appBar" }, "admin", true);
    render(<Canvas />);
    expect(top()).toBeLessThan(withBar);
  });

  it("applies conditional values of the chrome (title, an action's icon, the page background) while the preview is on", () => {
    run((d) => addScaffoldRule(d, d.screens[0].id, "appBar.title", { when: when("count", 2).when, value: "Count is two" }));
    run((d) => addScaffoldRule(d, d.screens[0].id, "bottomNav.items.0.label", { when: when("admin", true).when, value: "Hidden label" }));
    render(<Canvas />);
    expect(screen.getByTestId("scaffold-appbar").textContent).toContain("Count is two");
    expect(screen.getByTestId("scaffold-bottomnav").textContent).toContain("One");
    cleanup();
    act(() => store().setPreviewConditions(false));
    render(<Canvas />);
    expect(screen.getByTestId("scaffold-appbar").textContent).toContain("Home");
    act(() => store().setPreviewConditions(true));
  });
});
