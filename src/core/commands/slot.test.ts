import { describe, expect, it } from "vitest";
import { generateDart } from "@/core/codegen";
import { createWidgetNode, expandInstances, findNode, locateNodeInProject, parseProject, selectableNodeId, validateInvariants, type ProjectDocument } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { validateLayout } from "@/core/layout";
import { addComponentSlot, addSlotContent, detachInstance, exposeComponentProp, removeComponentSlot, setComponentSlot } from "./component-commands";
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
    expect(src("lib/shared/widgets/info_panel.dart")).toContain("this.children = const []");
    expect(src("lib/shared/widgets/info_panel.dart")).toContain("children: [Text('Always shown'), ...children]");
    expect(src("lib/shared/widgets/frame.dart")).toContain("child: child ?? Text('Default content')");
    const screen = src("lib/features/showcase/presentation/showcase_screen.dart").replace(/\s+/g, " ");
    expect(screen).toContain("InfoPanel( heading: 'News', footer:");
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

describe("named slots", () => {
  const named = createShowcaseProject();
  const slotsOf = (d: ProjectDocument) => d.components.find((c) => c.id === "cmp_panel")?.slots ?? [];

  it("the showcase with named slots is valid and round-trips", () => {
    expect(validateInvariants(named)).toEqual([]);
    expect(parseProject(JSON.parse(JSON.stringify(named))).ok).toBe(true);
  });

  it("expands each content block into its slot node, keeping real ids and dropping the wrapper", () => {
    const panel = findNode(named.screens[0].root, "s-panel");
    if (!panel) throw new Error("missing instance");
    const tree = expandInstances(named, panel);
    expect(findNode(tree, "s-panel::pn-footer")?.children.map((c) => c.id)).toEqual(["s-panel-footer-t"]); // single slot: replaces the default content
    expect(findNode(tree, "s-panel::pn-actions")?.children.map((c) => c.id)).toEqual(["s-panel-ok", "s-panel-cancel"]);
    expect(findNode(tree, "s-panel-footer")).toBeNull(); // the SlotContent wrapper is not rendered
    const slot = findNode(tree, "s-panel::pn-slot");
    expect(slot?.children.map((c) => c.id)).toEqual(["s-panel::pn-default", "s-panel-t1", "s-panel-btn"]); // default slot unaffected
  });

  it("an instance without a block keeps the slot's default content", () => {
    const d = structuredClone(named);
    const panel = findNode(d.screens[0].root, "s-panel");
    if (panel) panel.children = panel.children.filter((c) => c.id !== "s-panel-footer");
    const footer = findNode(expandInstances(d, panel ?? d.screens[0].root), "s-panel::pn-footer");
    expect(footer?.children.map((c) => c.id)).toEqual(["s-panel::pn-footer-default"]);
  });

  it("adds and removes named slots with name, candidate and uniqueness rules", () => {
    const base = createShowcaseProject();
    expect(addComponentSlot(base, "cmp_product", "Header", "pc-col").ok).toBe(false); // lowerCamelCase
    expect(addComponentSlot(base, "cmp_product", "children", "pc-col").ok).toBe(false); // reserved
    expect(addComponentSlot(base, "cmp_product", "title", "pc-col").ok).toBe(false); // an existing parameter
    expect(addComponentSlot(base, "cmp_product", "header", "pc-title").ok).toBe(false); // Text cannot hold widgets
    const added = ok(addComponentSlot(base, "cmp_product", "header", "pc-col"));
    expect(addComponentSlot(added, "cmp_product", "header", "pc-root").ok).toBe(false); // name taken
    expect(addComponentSlot(added, "cmp_product", "other", "pc-col").ok).toBe(false); // node already a slot
    const refused = removeComponentSlot(named, "cmp_panel", "actions");
    expect(!refused.ok && refused.error.code).toBe("in-use");
    expect(ok(removeComponentSlot(added, "cmp_product", "header")).components.find((c) => c.id === "cmp_product")?.slots).toBeUndefined();
  });

  it("a parameter cannot take a slot's name", () => {
    expect(exposeComponentProp(named, "cmp_panel", { nodeId: "pn-title", prop: "text", key: "footer" }).ok).toBe(false);
  });

  it("creates content blocks, and accepts widgets in them according to the slot's rules", () => {
    const base = createShowcaseProject();
    const inst = base.screens[0].root.children.find((c) => c.id === "s-panel");
    if (inst) inst.children = inst.children.filter((c) => c.type !== "SlotContent");
    const withBlock = ok(addSlotContent(base, "s-panel", "footer"));
    const block = locateNodeInProject(withBlock, "s-panel")?.node.children.find((c) => c.type === "SlotContent");
    if (!block) throw new Error("no block");
    expect(addSlotContent(withBlock, "s-panel", "footer").ok).toBe(false); // one block per slot
    expect(addSlotContent(withBlock, "s-panel", "nope").ok).toBe(false);
    const first = ok(insertNode(withBlock, { parentId: block.id, node: text("one") }));
    const second = insertNode(first, { parentId: block.id, node: text("two") });
    expect(!second.ok && second.error.message).toContain("already has a child"); // the footer slot is a single-child Padding
    expect(validateInvariants(first)).toEqual([]);
  });

  it("refuses to delete a slot node that instances fill, and removes the slot when nobody does", () => {
    const refused = deleteNode(named, "pn-actions");
    expect(!refused.ok && refused.error.code).toBe("in-use");
    let emptied = named;
    emptied = ok(deleteNode(emptied, "s-panel-ok"));
    emptied = ok(deleteNode(emptied, "s-panel-cancel"));
    const cleared = ok(deleteNode(emptied, "pn-actions"));
    expect(slotsOf(cleared).map((s) => s.key)).toEqual(["footer"]);
    const panel = locateNodeInProject(cleared, "s-panel")?.node;
    expect(panel?.children.some((c) => c.type === "SlotContent" && c.props.slot === "actions")).toBe(false);
    expect(validateInvariants(cleared)).toEqual([]);
  });

  it("detaches an instance with all its slot content in place", () => {
    const detached = ok(detachInstance(named, "s-panel"));
    const json = JSON.stringify(detached.screens[0].root);
    for (const t of ["Updated today", "OK", "Cancel", "First item"]) expect(json).toContain(t);
    expect(json).not.toContain("SlotContent");
    expect(validateInvariants(detached)).toEqual([]);
  });

  it("is checked on import: unknown slot, duplicate block, content in a missing slot", () => {
    const bad = structuredClone(named);
    const panel = findNode(bad.screens[0].root, "s-panel");
    panel?.children.push({ id: "dup", type: "SlotContent", props: { slot: "footer" }, children: [] }, { id: "ghost", type: "SlotContent", props: { slot: "ghost" }, children: [] });
    const messages = validateInvariants(bad).map((i) => i.message).join("|");
    expect(messages).toContain("two content blocks");
    expect(messages).toContain('no slot named "ghost"');
  });

  it("exports one parameter per slot and passes the blocks by name", () => {
    const files = generateDart(named);
    const panelSrc = files.files.find((f) => f.path === "lib/shared/widgets/info_panel.dart")?.content ?? "";
    expect(panelSrc).toContain("this.footer,");
    expect(panelSrc).toContain("this.actions = const [],");
    expect(panelSrc).toContain("child: footer ?? Text('No footer'");
    expect(panelSrc).toContain("children: actions,");
    const screen = (files.files.find((f) => f.path === "lib/features/showcase/presentation/showcase_screen.dart")?.content ?? "").replace(/\s+/g, " ");
    expect(screen).toContain("footer: Text('Updated today'), actions: [");
    expect(files.diagnostics).toEqual([]);
  });

  it("flags content for a slot that no longer exists instead of dropping it silently", () => {
    const bad = structuredClone(named);
    bad.components[1].slots = [{ key: "footer", nodeId: "pn-footer" }];
    expect(generateDart(bad).diagnostics.some((d) => d.code === "codegen/missing-slot")).toBe(true);
  });
});
