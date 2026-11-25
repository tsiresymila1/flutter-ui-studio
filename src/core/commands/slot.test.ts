import { describe, expect, it } from "vitest";
import { generateDart } from "@/core/codegen";
import { createWidgetNode, expandInstances, findNode, locateNodeInProject, parseProject, selectableNodeId, validateInvariants, type ProjectDocument } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { validateLayout } from "@/core/layout";
import { detachInstance, exposeComponentProp, setComponentSlot } from "./component-commands";
import { deleteNode, insertNode, moveNode } from "./node-commands";

const doc = createShowcaseProject();
const ok = (r: { ok: boolean } & Record<string, unknown>): ProjectDocument => {
  if (!r.ok) throw new Error(String((r.error as { message: string }).message));
  return r.doc as ProjectDocument;
};
const text = (t: string) => ({ ...createWidgetNode("Text"), props: { text: t } });

describe("content slots", () => {
  it("the showcase (with slotted instances) is valid and round-trips", () => {
    expect(validateInvariants(doc)).toEqual([]);
    expect(parseProject(JSON.parse(JSON.stringify(doc))).ok).toBe(true);
  });

  it("expands an instance's children into the slot, keeping their own ids selectable", () => {
    const screen = doc.screens[0];
    const panel = findNode(screen.root, "s-panel");
    if (!panel) throw new Error("missing instance");
    const expanded = expandInstances(doc, panel);
    const slot = findNode(expanded, "s-panel::pn-slot");
    expect(slot?.children.map((c) => c.id)).toEqual(["s-panel::pn-default", "s-panel-t1", "s-panel-btn"]); // component's own first, then the instance's
    expect(selectableNodeId("s-panel-t1")).toBe("s-panel-t1"); // slot content is directly editable
    expect(selectableNodeId("s-panel::pn-default")).toBe("s-panel");
  });

  it("a single-child slot is replaced by the instance's child, and keeps its default when the instance is empty", () => {
    const framed = expandInstances(doc, findNode(doc.screens[0].root, "s-frame") ?? doc.screens[0].root);
    expect(framed.children.map((c) => c.id)).toEqual(["s-frame-t"]);
    const empty = expandInstances(doc, findNode(doc.screens[0].root, "s-frame-empty") ?? doc.screens[0].root);
    expect(empty.children.map((c) => c.id)).toEqual(["s-frame-empty::fr-default"]);
  });

  it("accepts children on an instance only through the slot's rules", () => {
    const root = doc.screens[0].root.id;
    // multi slot (Column): accepts more
    expect(insertNode(doc, { parentId: "s-panel", node: text("Another") }).ok).toBe(true);
    // single slot already holds a child
    const refused = insertNode(doc, { parentId: "s-frame", node: text("Second") });
    expect(!refused.ok && refused.error.message).toContain("already has a child");
    // component without a slot
    const noSlot = insertNode(doc, { parentId: "s-inst-default", node: text("X") });
    expect(!noSlot.ok && noSlot.error.message).toContain("no content slot");
    // slot widgets with a mandatory parent are still checked against the slot (a Column cannot hold Positioned)
    expect(insertNode(doc, { parentId: "s-panel", node: createWidgetNode("Positioned") }).ok).toBe(false);
    expect(root).toBeTruthy();
  });

  it("moves widgets into and out of an instance's slot", () => {
    const moved = ok(moveNode(doc, { nodeId: "s-avatar", newParentId: "s-panel", index: 0 }));
    expect(locateNodeInProject(moved, "s-avatar")?.parent?.id).toBe("s-panel");
    const out = ok(moveNode(moved, { nodeId: "s-panel-t1", newParentId: doc.screens[0].root.id, index: 0 }));
    expect(locateNodeInProject(out, "s-panel-t1")?.parent?.id).toBe(doc.screens[0].root.id);
  });

  it("sets and clears the slot with Flutter-sensible rules", () => {
    const blank = ok(setComponentSlot(doc, "cmp_product", "pc-col")); // a Column is a valid slot
    expect(blank.components.find((c) => c.id === "cmp_product")?.slotNodeId).toBe("pc-col");
    expect(setComponentSlot(doc, "cmp_product", "pc-title").ok).toBe(false); // Text cannot hold children
    expect(setComponentSlot(blank, "cmp_product", "pc-root").ok).toBe(false); // only one slot
    expect(ok(setComponentSlot(blank, "cmp_product", null)).components.find((c) => c.id === "cmp_product")?.slotNodeId).toBeUndefined();
    // instances with content pin the slot
    const refused = setComponentSlot(doc, "cmp_panel", null);
    expect(!refused.ok && refused.error.code).toBe("in-use");
  });

  it("refuses deleting a slot that instances fill, and clears the slot when nobody does", () => {
    const refused = deleteNode(doc, "pn-slot");
    expect(!refused.ok && refused.error.code).toBe("in-use");
    let emptied = doc;
    for (const id of ["s-panel-t1", "s-panel-btn"]) emptied = ok(deleteNode(emptied, id));
    const cleared = ok(deleteNode(emptied, "pn-slot"));
    expect(cleared.components.find((c) => c.id === "cmp_panel")?.slotNodeId).toBeUndefined();
    expect(validateInvariants(cleared)).toEqual([]);
  });

  it("detaching an instance keeps its content in place", () => {
    const detached = ok(detachInstance(doc, "s-panel"));
    const texts: string[] = [];
    const walk = (n: { type: string; props?: unknown; children: unknown[] }) => {
      if (n.type === "Text") texts.push((n.props as { text: string }).text);
      (n.children as (typeof n)[]).forEach(walk);
    };
    const screen = detached.screens[0].root;
    walk(screen);
    expect(texts).toEqual(expect.arrayContaining(["News", "Always shown", "First item"]));
    expect(validateInvariants(detached)).toEqual([]);
  });

  it("imports are checked: content on a component without a slot is invalid", () => {
    const broken = structuredClone(doc);
    const inst = findNode(broken.screens[0].root, "s-inst-default");
    if (inst) inst.children = [{ id: "stray", type: "Text", props: { text: "x" }, children: [] }];
    expect(validateInvariants(broken).some((i) => i.message.includes("no content slot"))).toBe(true);
    const missingSlot = structuredClone(doc);
    missingSlot.components[1].slotNodeId = "nope";
    expect(validateInvariants(missingSlot).some((i) => i.path.endsWith("slotNodeId"))).toBe(true);
  });

  it("reserves the constructor names of the slot as parameter names", () => {
    const r = exposeComponentProp(doc, "cmp_product", { nodeId: "pc-title", prop: "text", key: "children" });
    expect(r.ok).toBe(false);
  });

  it("lays slot content out as part of the component", () => {
    expect(validateLayout(doc).filter((d) => d.severity === "error" && d.nodeId?.startsWith("s-panel"))).toEqual([]);
  });
});

describe("slot codegen", () => {
  const files = generateDart(doc);
  const src = (path: string) => files.files.find((f) => f.path === path)?.content ?? "";

  it("emits child/children parameters and passes the instance's widgets", () => {
    expect(src("lib/widgets/info_panel.dart")).toContain("this.children = const []");
    expect(src("lib/widgets/info_panel.dart")).toContain("children: [Text('Always shown'), ...children]");
    expect(src("lib/widgets/frame.dart")).toContain("child: child ?? Text('Default content')");
    const screen = src("lib/screens/showcase_screen.dart").replace(/\s+/g, " ");
    expect(screen).toContain("InfoPanel( heading: 'News', children: [");
    expect(screen).toContain("Frame(child: Text('Framed'))");
    expect(screen).toContain("Frame(),");
  });

  it("reports content on a component without a slot instead of dropping it silently", () => {
    const broken = structuredClone(doc);
    const inst = findNode(broken.screens[0].root, "s-inst-default");
    if (inst) inst.children = [{ id: "stray", type: "Text", props: { text: "x" }, children: [] }];
    expect(generateDart(broken).diagnostics.some((d) => d.code === "codegen/missing-slot")).toBe(true);
  });
});
