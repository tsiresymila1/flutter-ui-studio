// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addCustomWidget } from "@/core/commands";
import { createSampleProject, customWidgetsOf, validateInvariants, type WidgetNode } from "@/core/document";
import { ComponentsPanel } from "@/features/components/ComponentsPanel";
import { useEditorStore } from "@/features/editor/store";
import { InspectorPanel } from "@/features/inspector/InspectorPanel";

const store = () => useEditorStore.getState();
const doc = () => store().history.present;
const instances = (): Extract<WidgetNode, { type: "CustomWidget" }>[] => {
  const out: Extract<WidgetNode, { type: "CustomWidget" }>[] = [];
  const walk = (n: WidgetNode) => {
    if (n.type === "CustomWidget") out.push(n);
    n.children.forEach(walk);
  };
  doc().screens.forEach((s) => walk(s.root));
  return out;
};

// jsdom has no <dialog> modal API.
HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

beforeEach(() => {
  act(() => store().loadProject(createSampleProject()));
});
afterEach(cleanup);

describe("Custom widgets", () => {
  it("adds a widget, declares props in the dialog, inserts it, and edits an instance's values in the inspector", () => {
    render(
      <>
        <ComponentsPanel />
        <InspectorPanel />
      </>,
    );
    fireEvent.click(screen.getByLabelText("Add custom widget"));
    expect(customWidgetsOf(doc()).map((w) => w.name)).toEqual(["CustomWidget1"]);

    fireEvent.click(screen.getByLabelText("Add prop"));
    fireEvent.click(screen.getByLabelText("Add prop"));
    expect(customWidgetsOf(doc())[0].props).toEqual([{ key: "prop1", type: "string" }, { key: "prop2", type: "string" }]);

    const name = screen.getByLabelText("Prop 1 name") as HTMLInputElement;
    fireEvent.change(name, { target: { value: "title" } });
    fireEvent.blur(name);
    const second = screen.getByLabelText("Prop 2 name") as HTMLInputElement;
    fireEvent.change(second, { target: { value: "class" } });
    fireEvent.blur(second);
    expect(screen.getByRole("alert").textContent).toMatch(/reserved/);
    expect(customWidgetsOf(doc())[0].props.map((p) => p.key)).toEqual(["title", "prop2"]);

    const renamed = screen.getByLabelText("Custom widget name") as HTMLInputElement;
    fireEvent.change(renamed, { target: { value: "Card" } });
    fireEvent.blur(renamed);
    expect(customWidgetsOf(doc())[0].name).toBe("CustomWidget1");

    fireEvent.click(screen.getByLabelText("Close custom widget editor"));
    act(() => store().select("node-root"));
    fireEvent.click(screen.getByLabelText("Insert CustomWidget1"));
    expect(instances()).toHaveLength(1);
    expect(validateInvariants(doc())).toEqual([]);

    act(() => store().select(instances()[0].id));
    const title = screen.getByLabelText("title") as HTMLInputElement;
    fireEvent.change(title, { target: { value: "Hello" } });
    fireEvent.blur(title);
    expect(instances()[0].props.values).toEqual({ title: "Hello" });
    fireEvent.click(screen.getByLabelText("Reset title"));
    expect(instances()[0].props.values).toEqual({});
  });

  it("installs a packaged widget template with its imports", () => {
    render(<ComponentsPanel />);
    fireEvent.click(screen.getByLabelText("Add Audio player template"));
    expect(customWidgetsOf(doc()).map((w) => w.name)).toContain("AudioPlayer");
    expect(customWidgetsOf(doc()).find((w) => w.name === "AudioPlayer")?.imports).toContain("package:audioplayers/audioplayers.dart");
  });

  it("edits select choices and the raw Dart token flag in the definition editor", () => {
    act(() => void store().run((d) => addCustomWidget(d, { name: "Player", props: [{ key: "mode", type: "select", options: [{ value: "a" }] }] })));
    render(<ComponentsPanel />);
    fireEvent.click(screen.getByLabelText("Edit Player"));
    const choices = screen.getByLabelText("Prop 1 choices") as HTMLTextAreaElement;
    fireEvent.change(choices, { target: { value: "PlayerMode.mediaPlayer\nPlayerMode.audioSource = Audio source" } });
    fireEvent.click(screen.getByLabelText("Prop 1 raw Dart token"));
    expect(customWidgetsOf(doc())[0].props[0]).toMatchObject({
      raw: true,
      options: [{ value: "PlayerMode.mediaPlayer" }, { value: "PlayerMode.audioSource", label: "Audio source" }],
    });
    expect(validateInvariants(doc())).toEqual([]);
  });

  it("offers a custom widget as the screen's bottom bar", () => {
    act(() => void store().run((d) => addCustomWidget(d, { name: "Bar", props: [{ key: "label", type: "string" }] })));
    act(() => store().select(null));
    render(<InspectorPanel />);
    expect(screen.getByLabelText("Custom bottom bar")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Add Custom bottom bar"));
    expect(doc().screens[0].scaffold?.customBottomBar).toEqual({ widgetId: "", values: {} });
    expect(screen.getByLabelText("Custom widget")).toBeTruthy();
  });

  it("offers an action prop whose callback is chosen on the instance", () => {
    act(() => void store().run((d) => addCustomWidget(d, { name: "Tapper", props: [{ key: "onTap", type: "action" }] })));
    render(
      <>
        <ComponentsPanel />
        <InspectorPanel />
      </>,
    );
    fireEvent.click(screen.getByLabelText("Edit Tapper"));
    expect(screen.getByText("set on instance")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Close custom widget editor"));
    act(() => store().select("node-root"));
    fireEvent.click(screen.getByLabelText("Insert Tapper"));
    act(() => store().select(instances()[0].id));
    expect(screen.getByLabelText("onTap type")).toBeTruthy();
    expect(validateInvariants(doc())).toEqual([]);
  });

  it("shows a slot row for widget props and refuses to delete a widget that is in use", () => {
    act(() => void store().run((d) => addCustomWidget(d, { name: "Frame", props: [{ key: "body", type: "widget" }, { key: "dense", type: "bool" }] })));
    render(
      <>
        <ComponentsPanel />
        <InspectorPanel />
      </>,
    );
    act(() => store().select("node-root"));
    fireEvent.click(screen.getByLabelText("Insert Frame"));
    act(() => store().select(instances()[0].id));
    expect(screen.getByLabelText("Open body content")).toBeTruthy();
    const dense = screen.getByLabelText("dense") as HTMLInputElement;
    fireEvent.click(dense);
    expect(instances()[0].props.values).toEqual({ dense: true });

    fireEvent.click(screen.getByLabelText("Delete Frame"));
    expect(customWidgetsOf(doc())).toHaveLength(1);
  });
});
