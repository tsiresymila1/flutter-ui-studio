// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createWidgetNode, type StateVariable, type WidgetNode } from "@/core/document";
import { SCREEN_CONSTRAINTS } from "@/core/layout";
import { BASELINE_SCHEME } from "@/core/theme";
import { renderNode } from "./preview/render-node";

afterEach(cleanup);
const v = (id: string, name: string, type: StateVariable["type"], initial: StateVariable["initial"]): StateVariable => ({ id, name, type, initial, scope: { type: "app" } });
const variables = [v("v1", "userName", "string", "Ana"), v("v2", "enabled", "bool", true), v("v3", "level", "double", 0.4)];
const node = (type: "Text" | "Button" | "Switch" | "Slider" | "TextField", props: Record<string, unknown>) => {
  const n = createWidgetNode(type) as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, ...props } } as WidgetNode;
};
const paint = (n: WidgetNode) => render(<div>{renderNode(n, SCREEN_CONSTRAINTS, { theme: { colors: [], textStyles: [] }, scheme: BASELINE_SCHEME, variables })}</div>);

const html = (c: HTMLElement) => c.innerHTML.replace(/data-node-id="[^"]*"/g, "");

describe("state on the canvas", () => {
  it("fills {{state.x}} in Text and Button and leaves unknown names", () => {
    expect(paint(node("Text", { text: "Hi {{state.userName}} {{state.nope}}" })).container.textContent).toBe("Hi Ana {{state.nope}}");
    expect(paint(node("Button", { label: "Save {{state.userName}}" })).container.textContent).toBe("Save Ana");
  });

  it("shows the bound variable's initial value in form widgets", () => {
    const off = paint(node("Switch", { value: false, valueVariable: "v2" })).container;
    expect(html(off)).toBe(html(paint(node("Switch", { value: true })).container));
    const slider = paint(node("Slider", { value: 0, min: 0, max: 1, valueVariable: "v3" })).container;
    expect(html(slider)).toBe(html(paint(node("Slider", { value: 0.4, min: 0, max: 1 })).container));
    expect(paint(node("TextField", { hintText: "", valueVariable: "v1" })).container.textContent).toContain("Ana");
  });

  it("ignores a binding whose variable has the wrong type", () => {
    const wrong = paint(node("Switch", { value: false, valueVariable: "v1" })).container;
    expect(html(wrong)).toBe(html(paint(node("Switch", { value: false })).container));
  });
});
