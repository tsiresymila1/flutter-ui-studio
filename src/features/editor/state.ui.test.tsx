// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addVariable, setNodeProp } from "@/core/commands";
import { createSampleProject, locateNodeInProject, variablesOf } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { InspectorPanel } from "@/features/inspector/InspectorPanel";
import { StatePanel } from "./StatePanel";
import { useEditorStore } from "./store";

const store = () => useEditorStore.getState();
const doc = () => store().history.present;
const idOf = (name: string) => variablesOf(doc()).find((v) => v.name === name)?.id ?? "";

beforeEach(() => act(() => store().loadProject(createSampleProject())));
afterEach(cleanup);

describe("State panel", () => {
  it("adds, renames (on blur) and deletes a variable", () => {
    render(<StatePanel />);
    expect(screen.getByText(/Variables hold values/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Add/ }));
    expect(variablesOf(doc()).map((v) => v.name)).toEqual(["variable1"]);
    const name = screen.getByLabelText("Name of variable variable1") as HTMLInputElement;
    fireEvent.change(name, { target: { value: "email" } });
    expect(variablesOf(doc())[0].name).toBe("variable1"); // not committed while typing
    fireEvent.blur(name);
    expect(variablesOf(doc())[0].name).toBe("email");
    fireEvent.click(screen.getByLabelText("Delete variable email"));
    expect(variablesOf(doc())).toEqual([]);
  });

  it("refuses an invalid name and says why, and refuses deleting a used variable", () => {
    act(() => void store().run((d) => addVariable(d, { name: "label", type: "string", initial: "Hi" })));
    render(<StatePanel />);
    const name = screen.getByLabelText("Name of variable label") as HTMLInputElement;
    fireEvent.change(name, { target: { value: "Bad name" } });
    fireEvent.blur(name);
    expect(variablesOf(doc())[0].name).toBe("label");
    expect(store().notice?.message).toMatch(/lowerCamelCase/);
    const textId = "node-title";
    act(() => void store().run((d) => setNodeProp(d, textId, "text", "Hello {{state.label}}")));
    expect(screen.getByText(/Used 1 time/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Delete variable label"));
    expect(variablesOf(doc())).toHaveLength(1);
    expect(store().notice?.message).toMatch(/used 1 time/);
  });

  it("edits the initial value by type", () => {
    act(() => void store().run((d) => addVariable(d, { name: "count", type: "int", initial: 1 })));
    render(<StatePanel />);
    fireEvent.change(screen.getByLabelText("Initial value of count"), { target: { value: "5" } });
    expect(variablesOf(doc())[0].initial).toBe(5);
  });
});

describe("Inspector with state", () => {
  beforeEach(() => {
    act(() => store().loadProject(createShowcaseProject()));
    act(() => void store().run((d) => addVariable(d, { name: "agree", type: "bool", initial: true })));
  });

  it("shows a note instead of the static value of a bound widget, and keeps the binding control", () => {
    act(() => void store().run((d) => setNodeProp(d, "s-switch", "valueVariable", idOf("agree"))));
    act(() => store().select("s-switch"));
    render(<InspectorPanel />);
    expect(screen.getByText("Bound to agree")).toBeTruthy();
    expect(screen.getByLabelText("Bind to")).toBeTruthy();
    expect(screen.queryByLabelText("On")).toBeNull();
  });

  it("offers the binding control with a hint when no variable of the right type exists", () => {
    act(() => store().select("s-field"));
    render(<InspectorPanel />);
    expect(screen.getByLabelText("Bind to")).toBeTruthy();
    expect(screen.getByText(/Create a string variable in the State tab/)).toBeTruthy();
  });

  it("edits a Set variable action: variable and value", () => {
    act(() => void store().run((d) => setNodeProp(d, "s-btn", "onPressed", { type: "set", variableId: idOf("agree"), value: true })));
    act(() => store().select("s-btn"));
    render(<InspectorPanel />);
    expect(screen.getByLabelText("On press variable")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("On press value"));
    expect((locateNodeInProject(doc(), "s-btn")?.node as { props: { onPressed: { value: boolean } } }).props.onPressed.value).toBe(false);
  });

  it("shows a variable argument of a called function", () => {
    act(() => void store().run((d) => setNodeProp(d, "s-btn", "onPressed", { type: "call", name: "go", args: [{ type: "variable", variableId: idOf("agree") }] })));
    act(() => store().select("s-btn"));
    render(<InspectorPanel />);
    expect(screen.getByLabelText("On press argument 1")).toBeTruthy();
    expect(screen.getByLabelText("On press argument 1 type")).toBeTruthy();
  });
});
