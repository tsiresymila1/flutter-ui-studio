import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createStarterProject, createWidgetNode } from "@/core/document/factory";
import { parseProject } from "@/core/document/validate";
import type { WidgetNode } from "@/core/document/types";
import { generateDart } from "./generate";

const project = () => {
  const doc = createStarterProject("Widgets", "blank");
  const kinds = ["Progress", "Badge", "Chip", "Tooltip", "ExpansionTile", "SearchBar", "PageView", "TabBar", "WebView", "VideoPlayer"] as const;
  for (const kind of kinds) {
    const node = createWidgetNode(kind);
    if (kind === "ExpansionTile") node.children.push(createWidgetNode("Text") as WidgetNode);
    if (kind === "PageView") { const c = createWidgetNode("Text"); (c.props as { text: string }).text = "Page 1"; node.children.push(c as WidgetNode); }
    doc.screens[0].root.children.push(node as WidgetNode);
  }
  const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.value;
};

describe("extra FlutterFlow widgets", () => {
  const result = generateDart(project(), { project: true });
  const home = result.files.find((f) => f.path.includes("home"))?.content ?? "";

  it("dumps the project when WIDGETS_DIR is set", () => {
    const out = process.env.WIDGETS_DIR;
    if (!out) return;
    for (const file of result.files) {
      const target = join(out, file.path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, file.content);
    }
  });

  it("has no codegen errors", () => {
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("emits real Flutter widgets for each new block", () => {
    for (const widget of ["CircularProgressIndicator(", "Badge(", "Chip(", "Tooltip(", "ExpansionTile(", "SearchBar(", "PageView(", "DefaultTabController(", "WebViewWidget(", "VideoPlayer("]) {
      expect(home).toContain(widget);
    }
  });
});
