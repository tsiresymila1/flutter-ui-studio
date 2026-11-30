// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createStressProject } from "@/core/document/stress";
import { useEditorStore } from "./store";

describe("selection performance", () => {
  it("does not change the document identity, so a closed code panel never regenerates Dart", () => {
    act(() => useEditorStore.getState().loadProject(createStressProject(500)));
    const before = useEditorStore.getState().history.present;
    const nodeId = before.screens[0].root.children[250].id;
    act(() => useEditorStore.getState().select(nodeId));
    const after = useEditorStore.getState().history.present;
    expect(after).toBe(before);
    expect(useEditorStore.getState().selectedNodeId).toBe(nodeId);
    expect(useEditorStore.getState().bottomOpen).toBe(false);
  });
});
