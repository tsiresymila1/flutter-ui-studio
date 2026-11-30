// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createStressProject } from "@/core/document/stress";
import { useEditorStore } from "@/features/editor/store";
import { WidgetTree } from "./WidgetTree";

afterEach(cleanup);

describe("large widget tree rendering", () => {
  it("virtualizes a 500-node tree to a small DOM window", () => {
    act(() => useEditorStore.getState().loadProject(createStressProject(500)));
    const view = render(<WidgetTree />);
    const rows = view.container.querySelectorAll("[data-layer-id]");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(100);
    expect(useEditorStore.getState().history.present.screens[0].root.children).toHaveLength(500);
  });
});
