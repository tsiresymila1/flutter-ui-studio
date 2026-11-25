// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSampleProject, getComponent, locateNodeInProject, validateInvariants, type WidgetNode } from "@/core/document";
import { useEditorStore } from "@/features/editor/store";
import { InspectorPanel } from "@/features/inspector/InspectorPanel";
import { ComponentsPanel } from "./ComponentsPanel";

const store = () => useEditorStore.getState();
const doc = () => store().history.present;

beforeEach(() => {
  act(() => store().loadProject(createSampleProject()));
});
afterEach(cleanup);

function instanceOf(root: WidgetNode): Extract<WidgetNode, { type: "ComponentInstance" }> {
  const found = root.children.flatMap((c) => [c, ...c.children]).find((n) => n.type === "ComponentInstance");
  if (!found || found.type !== "ComponentInstance") throw new Error("no instance");
  return found;
}

describe("Components panel", () => {
  it("explains how to create a component and disables the action without a valid selection", () => {
    render(<ComponentsPanel />);
    expect(screen.getByText("No components yet")).toBeTruthy();
    expect((screen.getByRole("button", { name: /From selection/ }) as HTMLButtonElement).disabled).toBe(true);
    act(() => store().select("node-root"));
    expect((screen.getByRole("button", { name: /From selection/ }) as HTMLButtonElement).disabled).toBe(true);
    act(() => store().select("node-box"));
    expect((screen.getByRole("button", { name: /From selection/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("creates a component from the selection, then edits its definition and exposes a parameter", () => {
    render(
      <>
        <ComponentsPanel />
        <InspectorPanel />
      </>,
    );
    act(() => store().select("node-box"));
    fireEvent.click(screen.getByRole("button", { name: /From selection/ }));
    expect(doc().components).toHaveLength(1);
    expect(validateInvariants(doc())).toEqual([]);
    const component = doc().components[0];
    expect(component.name).toBe("Container");
    // The new instance is selected and shows the parameter-less state.
    expect(store().selectedNodeId).toBe(instanceOf(doc().screens[0].root).id);
    expect(screen.getByText(/has no parameters/)).toBeTruthy();

    // Open the definition and expose the text of the inner widget.
    fireEvent.click(screen.getByRole("button", { name: `Edit ${component.name}` }));
    expect(store().activeComponentId).toBe(component.id);
    act(() => store().select("node-box-text"));
    fireEvent.click(screen.getByRole("button", { name: "Expose Content as a component parameter" }));
    expect(getComponent(doc(), component.id)?.exposedProps).toMatchObject([{ key: "text", target: { nodeId: "node-box-text", prop: "text" } }]);
    expect(screen.getByRole("region", { name: `Parameters of ${component.name}` })).toBeTruthy();

    // Back on the screen, the instance's inspector edits only the override.
    act(() => store().setActiveComponent(null));
    act(() => store().select(instanceOf(doc().screens[0].root).id));
    fireEvent.change(screen.getByLabelText("Content"), { target: { value: "Overridden" } });
    expect(instanceOf(doc().screens[0].root).props.overrides).toEqual({ text: "Overridden" });
    expect(getComponent(doc(), component.id)?.root.children[0]).toMatchObject({ props: { text: "Card" } });

    fireEvent.click(screen.getByLabelText("Reset Content to default"));
    expect(instanceOf(doc().screens[0].root).props.overrides).toEqual({});
  });

  it("refuses to delete a component that is still used and offers detach", () => {
    render(
      <>
        <ComponentsPanel />
        <InspectorPanel />
      </>,
    );
    act(() => store().select("node-box"));
    fireEvent.click(screen.getByRole("button", { name: /From selection/ }));
    const name = doc().components[0].name;
    fireEvent.click(screen.getByRole("button", { name: `Delete ${name}` }));
    expect(doc().components).toHaveLength(1);
    expect(store().notice?.message).toMatch(/used 1 time/);

    fireEvent.click(screen.getByRole("button", { name: /Detach/ }));
    const copy = doc().screens[0].root.children[2].children[1];
    expect(copy.type).toBe("Container");
    expect(copy.id).not.toBe("node-box"); // detached copies get fresh ids; the definition keeps its own
    fireEvent.click(screen.getByRole("button", { name: `Delete ${name}` }));
    expect(doc().components).toHaveLength(0);
  });

  it("undoes the whole creation in one step", () => {
    render(<ComponentsPanel />);
    act(() => store().select("node-box"));
    fireEvent.click(screen.getByRole("button", { name: /From selection/ }));
    act(() => store().undo());
    expect(doc().components).toHaveLength(0);
    expect(locateNodeInProject(doc(), "node-box")?.node.type).toBe("Container");
  });
});

describe("Content slot", () => {
  it("marks a container as the slot while editing a component, and instances then accept children", () => {
    render(
      <>
        <ComponentsPanel />
        <InspectorPanel />
      </>,
    );
    act(() => store().select("node-box"));
    fireEvent.click(screen.getByRole("button", { name: /From selection/ }));
    const component = doc().components[0];
    act(() => store().setActiveComponent(component.id));
    act(() => store().select(component.root.id));
    fireEvent.click(screen.getByRole("button", { name: /Slot…/ }));
    fireEvent.click(screen.getByRole("button", { name: /Use as default slot/ }));
    expect(doc().components[0].slotNodeId).toBe(component.root.id);
    expect(screen.getByRole("button", { name: /Slot ✓/ })).toBeTruthy();

    act(() => store().setActiveComponent(null));
    const instance = instanceOf(doc().screens[0].root);
    act(() => store().select(instance.id));
    expect(screen.getByText(/Drag widgets onto this instance/)).toBeTruthy();
  });

  it("does not offer the slot for widgets that cannot hold children", () => {
    render(<InspectorPanel />);
    act(() => store().select("node-box"));
    render(<ComponentsPanel />);
    fireEvent.click(screen.getByRole("button", { name: /From selection/ }));
    const component = doc().components[0];
    act(() => store().setActiveComponent(component.id));
    act(() => store().select("node-box-text"));
    expect(screen.queryByRole("button", { name: /Slot…/ })).toBeNull();
  });
});
