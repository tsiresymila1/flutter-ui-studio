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

  it("offers a status bar and a safe area section on the screen", () => {
    render(<InspectorPanel />);
    expect(screen.getByRole("region", { name: "Status bar" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Safe area" })).toBeTruthy();
  });
});
