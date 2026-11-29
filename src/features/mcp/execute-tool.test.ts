import { describe, expect, it } from "vitest";
import { type CommandResult } from "@/core/commands";
import { createSampleProject, type ProjectDocument } from "@/core/document";
import { executeStudioTool } from "./execute-tool";

function harness() {
  let doc: ProjectDocument = createSampleProject();
  const run = (command: (d: ProjectDocument) => CommandResult): CommandResult => {
    const result = command(doc);
    if (result.ok) doc = result.doc;
    return result;
  };
  const getDoc = () => doc;
  return { run, getDoc };
}

describe("studio MCP tools", () => {
  it("summarizes and lists the open project", async () => {
    const { run, getDoc } = harness();
    const summary = (await executeStudioTool("get_project_summary", {}, run, getDoc)) as { screens: { name: string }[] };
    expect(summary.screens.map((s) => s.name)).toEqual(getDoc().screens.map((s) => s.name));
    const list = (await executeStudioTool("list_screens", {}, run, getDoc)) as { id: string }[];
    expect(list).toHaveLength(getDoc().screens.length);
  });

  it("adds a screen, inserts a widget and renames the screen", async () => {
    const { run, getDoc } = harness();
    const before = getDoc().screens.length;
    const added = (await executeStudioTool("add_screen", { name: "Panier" }, run, getDoc)) as { id: string };
    expect(getDoc().screens).toHaveLength(before + 1);
    expect(getDoc().screens.at(-1)?.id).toBe(added.id);

    const widget = (await executeStudioTool("add_widget", { screenId: added.id, type: "Text", props: { text: "Hello" } }, run, getDoc)) as { id: string; type: string };
    expect(widget.type).toBe("Text");
    expect(getDoc().screens.at(-1)?.root.children.some((child) => child.id === widget.id)).toBe(true);

    await executeStudioTool("rename_screen", { screenId: added.id, name: "Checkout" }, run, getDoc);
    expect(getDoc().screens.at(-1)?.name).toBe("Checkout");
  });

  it("refuses an unknown widget or a missing screen", async () => {
    const { run, getDoc } = harness();
    await expect(executeStudioTool("add_widget", { screenId: "missing", type: "Text" }, run, getDoc)).rejects.toThrow("not found");
    await expect(executeStudioTool("add_widget", { screenId: getDoc().screens[0].id, type: "Image" }, run, getDoc)).rejects.toThrow("Unsupported widget type");
    await expect(executeStudioTool("unknown", {}, run, getDoc)).rejects.toThrow("Unknown tool");
  });
});
