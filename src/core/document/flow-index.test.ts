import { describe, expect, it } from "vitest";
import { addFunction, addScreen, insertNode, renameScreen, setNodeProp, setScaffoldPart } from "@/core/commands";
import { createProject, createWidgetNode, stepsToFlow, type ProjectDocument, type WidgetNode } from "@/core/document";
import { filterFlows, listFlows } from "./flow-index";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const flow = () => stepsToFlow([{ type: "snackbar", message: "hi" }, { type: "wait", ms: 10 }]);

const build = () => {
  let doc = createProject("Flows");
  doc = ok(renameScreen(doc, doc.screens[0].id, "Home"));
  doc = ok(addScreen(doc, { name: "Settings" }));
  const button = createWidgetNode("Button") as WidgetNode;
  doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: button }));
  doc = ok(setNodeProp(doc, button.id, "label", "Sign In"));
  doc = ok(setNodeProp(doc, button.id, "onPressed", flow()));
  doc = ok(setScaffoldPart(doc, doc.screens[0].id, "onLoad", flow()));
  doc = ok(setScaffoldPart(doc, doc.screens[1].id, "onPause", flow()));
  doc = ok(addFunction(doc, { name: "track" }));
  return { doc, button };
};

describe("listFlows", () => {
  it("lists widget flows, screen events and functions, grouped by screen then global", () => {
    const { doc, button } = build();
    const entries = listFlows(doc);
    const titles = entries.map((e) => `${e.group.type === "screen" ? e.group.name : "Global"}: ${e.title}`);
    expect(titles).toContain("Home: On load");
    expect(titles).toContain('Home: Button "Sign In" · onPressed');
    expect(titles).toContain("Settings: On pause");
    expect(titles).toContain("Global: track");
    const widget = entries.find((e) => e.kind === "widget");
    expect(widget?.summary).toBe("2 blocks");
    expect(widget?.target).toMatchObject({ type: "widget", nodeId: button.id, path: "onPressed" });
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);
  });

  it("is empty for a project without flows or functions", () => {
    expect(listFlows(createProject("Empty"))).toEqual([]);
  });

  it("filters by scope and search", () => {
    const { doc } = build();
    const all = listFlows(doc);
    const home = doc.screens[0].id;
    expect(filterFlows(all, { scope: { screenId: home }, query: "" }).every((e) => e.group.type === "screen" && e.group.screenId === home)).toBe(true);
    expect(filterFlows(all, { scope: "global", query: "" }).map((e) => e.title)).toEqual(["track"]);
    expect(filterFlows(all, { scope: "all", query: "SIGN" })).toHaveLength(1);
    expect(filterFlows(all, { scope: "all", query: "settings" }).map((e) => e.title)).toEqual(["On pause"]);
    expect(filterFlows(all, { scope: "all", query: "zzz" })).toEqual([]);
  });
});
