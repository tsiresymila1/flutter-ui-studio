import { describe, expect, it } from "vitest";
import { createSampleProject } from "@/core/document";
import { flattenVisible, navigateTree } from "./tree-utils";

const root = createSampleProject().screens[0].root;

describe("flattenVisible", () => {
  it("lists nodes in document order with depth", () => {
    const rows = flattenVisible(root, new Set());
    expect(rows.map((r) => r.node.id)).toEqual(["node-root", "node-title", "node-pad", "node-btn", "node-row", "node-icon", "node-box", "node-box-text"]);
    expect(rows.find((r) => r.node.id === "node-box-text")?.depth).toBe(3);
  });

  it("hides descendants of collapsed nodes", () => {
    const rows = flattenVisible(root, new Set(["node-row"]));
    expect(rows.map((r) => r.node.id)).toEqual(["node-root", "node-title", "node-pad", "node-btn", "node-row"]);
    expect(rows.at(-1)?.expanded).toBe(false);
  });
});

describe("navigateTree", () => {
  const rows = flattenVisible(root, new Set(["node-row"]));
  it("moves with arrows, home and end", () => {
    expect(navigateTree(rows, "node-title", "ArrowDown").focusId).toBe("node-pad");
    expect(navigateTree(rows, "node-title", "ArrowUp").focusId).toBe("node-root");
    expect(navigateTree(rows, "node-title", "End").focusId).toBe("node-row");
    expect(navigateTree(rows, "node-row", "Home").focusId).toBe("node-root");
  });
  it("expands, enters and leaves branches", () => {
    expect(navigateTree(rows, "node-row", "ArrowRight").toggle).toEqual({ id: "node-row", expand: true });
    expect(navigateTree(rows, "node-pad", "ArrowRight").focusId).toBe("node-btn");
    expect(navigateTree(rows, "node-btn", "ArrowLeft").focusId).toBe("node-pad");
    expect(navigateTree(rows, "node-pad", "ArrowLeft").toggle).toEqual({ id: "node-pad", expand: false });
  });
});
