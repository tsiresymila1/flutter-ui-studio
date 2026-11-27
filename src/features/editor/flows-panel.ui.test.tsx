// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addFunction, insertNode, setNodeProp, setScaffoldPart } from "@/core/commands";
import { createSampleProject, createWidgetNode, stepsToFlow, type WidgetNode } from "@/core/document";
import { FlowsPanel } from "./FlowsPanel";
import { useEditorStore } from "./store";

const store = () => useEditorStore.getState();
const flow = () => stepsToFlow([{ type: "snackbar", message: "hi" }]);

HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

beforeEach(() => act(() => store().loadProject(createSampleProject())));
afterEach(cleanup);

describe("Flows tab", () => {
  it("shows an empty state when the project has no flow", () => {
    render(<FlowsPanel />);
    expect(screen.getByText("No flows yet")).toBeTruthy();
  });

  it("lists flows grouped by screen, filters by search and selects the widget on click", () => {
    const button = createWidgetNode("Button") as WidgetNode;
    const screenId = store().history.present.screens[0].id;
    act(() => {
      store().run((d) => insertNode(d, { parentId: d.screens[0].root.id, node: button }));
      store().run((d) => setNodeProp(d, button.id, "label", "Sign In"));
      store().run((d) => setNodeProp(d, button.id, "onPressed", flow()));
      store().run((d) => setScaffoldPart(d, screenId, "onRefresh", flow()));
      store().run((d) => addFunction(d, { name: "track" }));
    });
    render(<FlowsPanel />);
    const group = screen.getByRole("region", { name: store().history.present.screens[0].name });
    expect(within(group).getByText("On refresh")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Global" })).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Search flows"), { target: { value: "sign" } });
    expect(screen.queryByText("On refresh")).toBeNull();
    fireEvent.click(screen.getByText('Button "Sign In" · onPressed'));
    expect(store().selectedNodeId).toBe(button.id);
    expect(store().flowRequest).toMatchObject({ nodeId: button.id, path: "onPressed" });
    fireEvent.change(screen.getByPlaceholderText("Search flows"), { target: { value: "nothing-like-this" } });
    expect(screen.getByText("No flow matches")).toBeTruthy();
  });
});
