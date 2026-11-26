// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addVariable } from "@/core/commands";
import { createSampleProject, locateNodeInProject } from "@/core/document";
import { useEditorStore } from "@/features/editor/store";
import { InspectorPanel } from "./InspectorPanel";

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
const store = () => useEditorStore.getState();
const textNodeId = () => {
  const root = store().history.present.screens[0].root;
  const find = (n: typeof root): string | null => (n.type === "Text" ? n.id : (n.children.map(find).find(Boolean) ?? null));
  return find(root) ?? "";
};

beforeEach(() => {
  act(() => store().loadProject(createSampleProject()));
  act(() => void store().run((d) => addVariable(d, { name: "username", type: "string", initial: "" })));
  act(() => void store().run((d) => addVariable(d, { name: "score", type: "int", initial: 0 })));
  act(() => store().select(textNodeId()));
});
afterEach(cleanup);

describe("# suggestions in the inspector", () => {
  it("opens a list of variables when # is typed, filters it, and inserts {{state.name}} with the keyboard", () => {
    render(<InspectorPanel />);
    const field = screen.getByLabelText("Content") as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "Hi #us", selectionStart: 6, selectionEnd: 6 } });
    const list = screen.getByRole("listbox", { name: "Values you can insert" });
    expect(list.textContent).toContain("username");
    expect(list.textContent).not.toContain("score"); // filtered by "us"
    fireEvent.keyDown(field, { key: "Enter" });
    const id = textNodeId();
    const node = locateNodeInProject(store().history.present, id)?.node as { props: { text: string } };
    expect(node.props.text).toBe("Hi {{state.username}}");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("Escape closes the list without inserting, and a plain # in a URL does not open it", () => {
    render(<InspectorPanel />);
    const field = screen.getByLabelText("Content") as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "#", selectionStart: 1, selectionEnd: 1 } });
    expect(screen.getByRole("listbox")).toBeTruthy();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.change(field, { target: { value: "see https://x.dev/#top", selectionStart: 22, selectionEnd: 22 } });
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
