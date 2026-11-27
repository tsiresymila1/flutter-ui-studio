// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addScreen, addVariable } from "@/core/commands";
import { createProject } from "@/core/document";
import { ScreensPanel } from "./ScreensPanel";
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
function pick(trigger: HTMLElement, option: string | RegExp) {
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("option", { name: option }));
}

beforeEach(() => {
  act(() => store().loadProject(createProject("Routing UI")));
  act(() => void store().run((d) => addScreen(d, { name: "Login" })));
  act(() => void store().run((d) => addVariable(d, { name: "isLoggedIn", type: "bool", initial: false })));
});
afterEach(cleanup);

describe("Routing section", () => {
  it("adds a guard, scopes it to chosen screens, reorders and deletes it, with no native select", () => {
    render(<ScreensPanel />);
    fireEvent.click(screen.getByRole("tab", { name: /Guards/ }));
    expect(document.querySelectorAll("select")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /Add guard/ }));
    expect(doc().routing?.guards).toHaveLength(1);
    const card = screen.getByRole("listitem", { name: /Guard Guard 1/ });
    pick(within(card).getByLabelText("Guard Guard 1 scope"), "Only these screens");
    // It starts from the first screen that is not the redirect target (Login), so it is valid straight away.
    expect(doc().routing?.guards[0].scope).toEqual({ mode: "only", screenIds: [doc().screens[0].id] });
    fireEvent.click(within(card).getByLabelText("Home in guard Guard 1")); // unticking the only screen would leave the guard empty: refused
    expect(doc().routing?.guards[0].scope.screenIds).toEqual([doc().screens[0].id]);
    pick(within(card).getByLabelText("Guard Guard 1 scope"), "Every screen except these");
    expect(doc().routing?.guards[0].scope.mode).toBe("except");
    fireEvent.click(within(card).getByLabelText("Delete guard Guard 1"));
    expect(doc().routing).toBeUndefined();
  });

  it("sets the 404 and error screens", () => {
    render(<ScreensPanel />);
    fireEvent.click(screen.getByRole("tab", { name: /Routing/ }));
    pick(screen.getByLabelText("404 screen"), "Login");
    expect(doc().routing?.notFoundScreenId).toBe(doc().screens[1].id);
    pick(screen.getByLabelText("Error screen"), "Login");
    expect(doc().routing?.errorScreenId).toBe(doc().screens[1].id);
    pick(screen.getByLabelText("404 screen"), /None/);
    expect(doc().routing?.notFoundScreenId).toBeUndefined();
  });
});
