// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AssetsPanel } from "@/features/assets/AssetsPanel";
import { ComponentsPanel } from "@/features/components/ComponentsPanel";
import { InspectorPanel } from "@/features/inspector/InspectorPanel";
import { WidgetLibrary } from "@/features/widget-library/WidgetLibrary";
import { WidgetTree } from "@/features/widget-tree/WidgetTree";
import { addVariable } from "@/core/commands";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { ScreensPanel } from "./ScreensPanel";
import { StatePanel } from "./StatePanel";
import { ThemePanel } from "./ThemePanel";
import { useEditorStore } from "./store";

const store = () => useEditorStore.getState();
beforeEach(() => {
  act(() => store().loadProject(createShowcaseProject()));
  act(() => void store().run((d) => addVariable(d, { name: "agree", type: "bool", initial: true })));
});
afterEach(cleanup);

/** Controls that need an accessible name: buttons, inputs, selects, textareas, and ARIA widgets. */
function unnamed(container: HTMLElement): string[] {
  const out: string[] = [];
  const controls = container.querySelectorAll<HTMLElement>("button, input:not([type=hidden]), select, textarea, [role=button], [role=combobox], [role=treeitem]");
  for (const el of controls) {
    if (el.closest("[aria-hidden=true]")) continue; // hidden from assistive tech: no name needed
    const labelledBy = el.getAttribute("aria-labelledby");
    const labels = (el as HTMLInputElement).labels ? Array.from((el as HTMLInputElement).labels ?? []).map((l) => l.textContent?.trim()).join("") : "";
    const name =
      el.getAttribute("aria-label")?.trim() ||
      (labelledBy ? document.getElementById(labelledBy)?.textContent?.trim() : "") ||
      labels ||
      el.getAttribute("title")?.trim() ||
      (el.tagName === "INPUT" ? (el as HTMLInputElement).placeholder : "") ||
      el.textContent?.trim();
    if (!name) out.push(`${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""} ${el.className.toString().slice(0, 50)}`);
  }
  return out;
}

describe("accessible names", () => {
  const panels: [string, () => React.ReactElement, string | null][] = [
    ["Widget library", () => <WidgetLibrary />, null],
    ["Layers", () => <WidgetTree />, null],
    ["Screens", () => <ScreensPanel />, null],
    ["Theme", () => <ThemePanel />, null],
    ["State", () => <StatePanel />, null],
    ["Components", () => <ComponentsPanel />, null],
    ["Assets", () => <AssetsPanel />, null],
    ["Screen inspector", () => <InspectorPanel />, null],
    ...["s-btn", "s-field", "s-data-list", "s-data-grid", "s-tile", "s-slider", "s-img", "s-switch", "s-check", "s-card", "s-list", "s-inst", "s-tap-text", "s-avatar"].map(
      (id): [string, () => React.ReactElement, string | null] => [`Inspector for ${id}`, () => <InspectorPanel />, id],
    ),
  ];
  for (const [name, make, select] of panels) {
    it(`${name}: every control has a name`, () => {
      if (select) act(() => store().select(select));
      const { container } = render(make());
      expect(unnamed(container)).toEqual([]);
    });
  }
});
