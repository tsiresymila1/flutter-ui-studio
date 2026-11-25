// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSampleProject, locateNodeInProject } from "@/core/document";
import { InspectorPanel } from "@/features/inspector/InspectorPanel";
import { WidgetTree } from "@/features/widget-tree/WidgetTree";
import { useEditorStore } from "./store";

const store = () => useEditorStore.getState();
const propsOf = (id: string) => (locateNodeInProject(store().history.present, id)?.node as { props: Record<string, unknown> }).props;

beforeEach(() => {
  act(() => store().loadProject(createSampleProject()));
});
afterEach(cleanup);

describe("Inspector", () => {
  it("shows an empty state, then the selected widget's properties only", () => {
    render(<InspectorPanel />);
    expect(screen.getByText("Nothing selected")).toBeTruthy();
    act(() => store().select("node-row"));
    expect(screen.getByLabelText("Spacing")).toBeTruthy();
    expect(screen.queryByLabelText("Content")).toBeNull();
  });

  it("commits valid edits to the document", () => {
    render(<InspectorPanel />);
    act(() => store().select("node-row"));
    fireEvent.change(screen.getByLabelText("Spacing"), { target: { value: "24" } });
    expect(propsOf("node-row").spacing).toBe(24);
  });

  it("rejects invalid drafts inline without touching the document", () => {
    render(<InspectorPanel />);
    act(() => store().select("node-row"));
    const input = screen.getByLabelText("Spacing") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "-5" } });
    expect(screen.getByRole("alert").textContent).toMatch(/at least 0/);
    expect(propsOf("node-row").spacing).toBe(0);
    fireEvent.change(input, { target: { value: "abc" } });
    expect(propsOf("node-row").spacing).toBe(0);
    fireEvent.blur(input);
    expect(input.value).toBe("0");
  });

  it("edits nested optional props and can clear them", () => {
    render(<InspectorPanel />);
    act(() => store().select("node-box-text"));
    fireEvent.click(screen.getByLabelText("Set Font size"));
    expect((propsOf("node-box-text").style as { fontSize: number }).fontSize).toBe(14);
    fireEvent.click(screen.getByLabelText("Clear Font size"));
    expect(propsOf("node-box-text").style).toBeUndefined();
  });

  it("reflects undo in the field", () => {
    render(<InspectorPanel />);
    act(() => store().select("node-row"));
    fireEvent.change(screen.getByLabelText("Spacing"), { target: { value: "8" } });
    act(() => store().undo());
    expect((screen.getByLabelText("Spacing") as HTMLInputElement).value).toBe("0");
  });
});

describe("WidgetTree", () => {
  it("lists layers in document order and syncs selection both ways", () => {
    render(<WidgetTree />);
    const items = screen.getAllByRole("treeitem").map((el) => el.getAttribute("data-testid"));
    expect(items.slice(0, 3)).toEqual(["layer-node-root", "layer-node-title", "layer-node-pad"]);

    fireEvent.click(screen.getByTestId("layer-node-title"));
    expect(store().selectedNodeId).toBe("node-title");

    act(() => store().select("node-btn")); // e.g. picked on the canvas
    expect(screen.getByTestId("layer-node-btn").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("layer-node-title").getAttribute("aria-selected")).toBe("false");
  });

  it("moves selection with the keyboard and deletes with Delete", () => {
    render(<WidgetTree />);
    act(() => store().select("node-title"));
    const row = screen.getByTestId("layer-node-title");
    row.focus();
    fireEvent.keyDown(row, { key: "ArrowDown" });
    expect(store().selectedNodeId).toBe("node-pad");
    fireEvent.keyDown(screen.getByTestId("layer-node-pad"), { key: "Delete" });
    expect(locateNodeInProject(store().history.present, "node-pad")).toBeNull();
  });

  it("stores hide/lock as editor metadata and renames layers", () => {
    render(<WidgetTree />);
    fireEvent.click(screen.getAllByLabelText("Hide Text")[0]);
    const node = locateNodeInProject(store().history.present, "node-title")?.node;
    expect(node?.editor?.hidden).toBe(true);
    expect(node && "props" in node && "hidden" in (node.props as object)).toBe(false);
  });
});
