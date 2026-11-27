// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createSampleProject } from "@/core/document";
import { useEditorStore } from "@/features/editor/store";
import { InspectorPanel } from "./InspectorPanel";

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});
const store = () => useEditorStore.getState();
const pick = (trigger: HTMLElement, option: string | RegExp) => {
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("option", { name: option }));
};

beforeEach(() => act(() => store().loadProject(createSampleProject())));
afterEach(cleanup);

describe("screen body and wrap", () => {
  it("changes the screen's root widget from the Screen inspector, keeping the content", () => {
    render(<InspectorPanel />);
    const before = store().history.present.screens[0].root.children.length;
    pick(screen.getByLabelText("Screen body"), /Scroll view/);
    const root = store().history.present.screens[0].root;
    expect(root.type).toBe("SingleChildScrollView");
    expect(root.children[0].children).toHaveLength(before);
  });

  it("wraps the selected widget from the inspector header", () => {
    const first = store().history.present.screens[0].root.children[0];
    act(() => store().select(first.id));
    render(<InspectorPanel />);
    pick(screen.getByLabelText("Wrap in"), "Padding");
    const wrapper = store().history.present.screens[0].root.children[0];
    expect(wrapper.type).toBe("Padding");
    expect(wrapper.children[0].id).toBe(first.id);
  });

  it("adds an On load flow to the screen and opens the flow editor", () => {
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
    render(<InspectorPanel />);
    fireEvent.click(screen.getByLabelText("Add an On load flow"));
    expect(store().history.present.screens[0].scaffold?.onLoad).toMatchObject({ type: "flow", nodes: [] });
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Close action flow"));
    fireEvent.click(screen.getByLabelText("Remove On load"));
    expect(store().history.present.screens[0].scaffold?.onLoad).toBeUndefined();
  });

  it("offers every screen event and adds one", () => {
    render(<InspectorPanel />);
    for (const name of ["On load", "On dispose", "On resume", "On pause", "On refresh"]) expect(screen.getByRole("region", { name })).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Add an On pause flow"));
    expect(store().history.present.screens[0].scaffold?.onPause).toMatchObject({ type: "flow", nodes: [] });
  });

  it("offers a status bar and a safe area section on the screen", () => {
    render(<InspectorPanel />);
    expect(screen.getByRole("region", { name: "Status bar" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Safe area" })).toBeTruthy();
  });
});
