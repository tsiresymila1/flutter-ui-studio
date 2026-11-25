import { describe, expect, it } from "vitest";
import { createSampleProject } from "@/core/document";
import { resolveInsertion } from "./insertion";

const doc = createSampleProject();
const screen = "node-root"; // the active root widget

describe("resolveInsertion", () => {
  it("uses the screen root when nothing is targeted", () => {
    const r = resolveInsertion(doc, screen, "Text", null, false);
    expect(r).toEqual({ ok: true, parentId: "node-root", index: 3, intoTarget: true });
  });

  it("drops into a container that accepts children", () => {
    const r = resolveInsertion(doc, screen, "Text", "node-row", false);
    expect(r).toMatchObject({ ok: true, parentId: "node-row", intoTarget: true });
  });

  it("falls back to 'after the target' for leaf widgets", () => {
    const r = resolveInsertion(doc, screen, "Text", "node-title", false);
    expect(r).toEqual({ ok: true, parentId: "node-root", index: 1, intoTarget: false });
  });

  it("rejects invalid parents with a reason, and only ascends further when asked", () => {
    // Positioned is only valid under Stack; no ancestor is a Stack.
    const r = resolveInsertion(doc, screen, "Positioned", "node-btn", true);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason.length > 0).toBe(true);
    // Single-child Padding is full; without ascend we try its parent once.
    const r2 = resolveInsertion(doc, screen, "Text", "node-btn", false);
    expect(r2.ok).toBe(false);
    const r3 = resolveInsertion(doc, screen, "Text", "node-btn", true);
    expect(r3).toEqual({ ok: true, parentId: "node-root", index: 2, intoTarget: false });
  });
});
