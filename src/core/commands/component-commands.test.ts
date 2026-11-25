import { describe, expect, it } from "vitest";
import {
  createSampleProject,
  expandInstances,
  findComponentCycle,
  getComponent,
  listInstances,
  parseProject,
  selectableNodeId,
  serializeProject,
  validateInvariants,
  type ProjectDocument,
  type WidgetNode,
} from "@/core/document";
import {
  createComponentFromNode,
  createInstanceNode,
  deleteComponent,
  deleteNode,
  detachInstance,
  exposeComponentProp,
  insertNode,
  moveNode,
  renameComponent,
  resetInstanceOverrides,
  setInstanceOverride,
  setNodeProp,
  unexposeComponentProp,
  updateComponentParam,
  type CommandResult,
} from "@/core/commands";

function ok(result: CommandResult): ProjectDocument {
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.doc;
}

/** Sample project with `node-box` (Container > Text "Card") turned into the component "Card". */
function withCardComponent(): { doc: ProjectDocument; componentId: string; instanceId: string } {
  const base = createSampleProject();
  const doc = ok(createComponentFromNode(base, "node-box", "Card"));
  const component = doc.components[0];
  const instance = doc.screens[0].root.children[2].children[1];
  return { doc, componentId: component.id, instanceId: instance.id };
}

describe("createComponentFromNode", () => {
  it("moves the subtree into a component and leaves an instance in place", () => {
    const { doc, componentId, instanceId } = withCardComponent();
    expect(validateInvariants(doc)).toEqual([]);
    const component = getComponent(doc, componentId);
    expect(component?.name).toBe("Card");
    expect(component?.root.id).toBe("node-box");
    expect(component?.root.children[0].id).toBe("node-box-text");
    const instance = doc.screens[0].root.children[2].children[1];
    expect(instance).toMatchObject({ id: instanceId, type: "ComponentInstance", props: { componentId, overrides: {} } });
  });

  it("rejects screen roots, parent-bound widgets and unknown nodes", () => {
    const doc = createSampleProject();
    expect(createComponentFromNode(doc, "node-root")).toMatchObject({ ok: false, error: { code: "root-protected" } });
    expect(createComponentFromNode(doc, "nope")).toMatchObject({ ok: false, error: { code: "not-found" } });
    const inRow = ok(
      insertNode(doc, {
        parentId: "node-row",
        node: { id: "exp", type: "Expanded", props: { flex: 1 }, children: [] },
      }),
    );
    expect(createComponentFromNode(inRow, "exp")).toMatchObject({ ok: false, error: { code: "invalid-placement" } });
  });

  it("makes names unique", () => {
    const { doc } = withCardComponent();
    const again = ok(createComponentFromNode(doc, "node-title", "Card"));
    expect(again.components.map((c) => c.name)).toEqual(["Card", "Card 2"]);
  });
});

describe("parameters and overrides", () => {
  it("exposes a prop and applies an instance override without copying the subtree", () => {
    const { doc, componentId, instanceId } = withCardComponent();
    const exposed = ok(exposeComponentProp(doc, componentId, { nodeId: "node-box-text", prop: "text", key: "title", label: "Title" }));
    const overridden = ok(setInstanceOverride(exposed, instanceId, "title", "Hello"));
    expect(validateInvariants(overridden)).toEqual([]);

    const instance = overridden.screens[0].root.children[2].children[1];
    expect(instance.children).toEqual([]); // instances never copy the definition
    expect(instance.type === "ComponentInstance" && instance.props.overrides).toEqual({ title: "Hello" });

    const expanded = expandInstances(overridden, overridden.screens[0].root);
    const row = expanded.children[2];
    expect(row.children[1].type).toBe("Container");
    expect(row.children[1].id).toBe(`${instanceId}::node-box`);
    expect(selectableNodeId(row.children[1].id)).toBe(instanceId);
    const text = row.children[1].children[0];
    expect(text.type === "Text" && text.props.text).toBe("Hello");
    // The definition itself is untouched.
    expect(getComponent(overridden, componentId)?.root.children[0]).toMatchObject({ props: { text: "Card" } });
  });

  it("updates every instance when the definition changes", () => {
    const { doc, componentId } = withCardComponent();
    const second = ok(insertNode(doc, { parentId: "node-root", node: createInstanceNode(componentId) }));
    const edited = ok(setNodeProp(second, "node-box-text", "text", "Changed"));
    const expanded = expandInstances(edited, edited.screens[0].root);
    const texts: string[] = [];
    const collect = (n: WidgetNode) => {
      if (n.type === "Text" && n.id.endsWith("node-box-text")) texts.push(n.props.text);
      n.children.forEach(collect);
    };
    collect(expanded);
    expect(texts).toEqual(["Changed", "Changed"]);
  });

  it("validates overrides against the target prop schema", () => {
    const { doc, componentId, instanceId } = withCardComponent();
    const exposed = ok(exposeComponentProp(doc, componentId, { nodeId: "node-box", prop: "width", key: "boxWidth" }));
    expect(setInstanceOverride(exposed, instanceId, "boxWidth", -5)).toMatchObject({ ok: false, error: { code: "invalid-props" } });
    expect(setInstanceOverride(exposed, instanceId, "boxWidth", "wide")).toMatchObject({ ok: false });
    expect(setInstanceOverride(exposed, instanceId, "missing", 1)).toMatchObject({ ok: false, error: { code: "not-found" } });
    const good = ok(setInstanceOverride(exposed, instanceId, "boxWidth", "infinity"));
    expect(validateInvariants(good)).toEqual([]);
  });

  it("only exposes set, simple properties", () => {
    const { doc, componentId } = withCardComponent();
    // `padding` is optional and unset on the container.
    expect(exposeComponentProp(doc, componentId, { nodeId: "node-box", prop: "padding" })).toMatchObject({ ok: false });
    // composite controls cannot be parameters
    expect(exposeComponentProp(doc, componentId, { nodeId: "node-box", prop: "decoration.border" })).toMatchObject({ ok: false });
    expect(exposeComponentProp(doc, componentId, { nodeId: "node-box", prop: "nope" })).toMatchObject({ ok: false });
    const once = ok(exposeComponentProp(doc, componentId, { nodeId: "node-box-text", prop: "text" }));
    expect(exposeComponentProp(once, componentId, { nodeId: "node-box-text", prop: "text" })).toMatchObject({ ok: false });
    expect(exposeComponentProp(once, componentId, { nodeId: "node-box", prop: "width", key: "text" })).toMatchObject({ ok: false });
    expect(exposeComponentProp(once, componentId, { nodeId: "node-box", prop: "width", key: "1bad" })).toMatchObject({ ok: false });
  });

  it("scrubs overrides when a parameter is removed and follows key renames", () => {
    const { doc, componentId, instanceId } = withCardComponent();
    let cur = ok(exposeComponentProp(doc, componentId, { nodeId: "node-box-text", prop: "text", key: "title" }));
    cur = ok(setInstanceOverride(cur, instanceId, "title", "Hi"));

    const renamed = ok(updateComponentParam(cur, componentId, "title", { key: "heading", label: "Heading" }));
    expect(validateInvariants(renamed)).toEqual([]);
    const inst = renamed.screens[0].root.children[2].children[1];
    expect(inst.type === "ComponentInstance" && inst.props.overrides).toEqual({ heading: "Hi" });

    const removed = ok(unexposeComponentProp(renamed, componentId, "heading"));
    const inst2 = removed.screens[0].root.children[2].children[1];
    expect(inst2.type === "ComponentInstance" && inst2.props.overrides).toEqual({});
    expect(validateInvariants(removed)).toEqual([]);
  });

  it("refuses to clear a parameterised property, and prunes parameters when the widget is deleted", () => {
    const { doc, componentId, instanceId } = withCardComponent();
    let cur = ok(exposeComponentProp(doc, componentId, { nodeId: "node-box", prop: "width", key: "boxWidth" }));
    cur = ok(setInstanceOverride(cur, instanceId, "boxWidth", 200));
    expect(setNodeProp(cur, "node-box", "width", undefined)).toMatchObject({ ok: false, error: { code: "exposed-prop" } });

    cur = ok(exposeComponentProp(cur, componentId, { nodeId: "node-box-text", prop: "text", key: "title" }));
    const afterDelete = ok(deleteNode(cur, "node-box-text"));
    expect(getComponent(afterDelete, componentId)?.exposedProps.map((e) => e.key)).toEqual(["boxWidth"]);
    expect(validateInvariants(afterDelete)).toEqual([]);
  });

  it("resets overrides", () => {
    const { doc, componentId, instanceId } = withCardComponent();
    let cur = ok(exposeComponentProp(doc, componentId, { nodeId: "node-box-text", prop: "text", key: "title" }));
    expect(resetInstanceOverrides(cur, instanceId)).toMatchObject({ ok: false });
    cur = ok(setInstanceOverride(cur, instanceId, "title", "x"));
    cur = ok(resetInstanceOverrides(cur, instanceId));
    const inst = cur.screens[0].root.children[2].children[1];
    expect(inst.type === "ComponentInstance" && inst.props.overrides).toEqual({});
    cur = ok(setInstanceOverride(cur, instanceId, "title", "y"));
    cur = ok(setInstanceOverride(cur, instanceId, "title", undefined));
    expect(listInstances(cur, componentId)).toHaveLength(1);
  });

  it("tracks color token references held by overrides", () => {
    const { doc, componentId, instanceId } = withCardComponent();
    let cur = ok(exposeComponentProp(doc, componentId, { nodeId: "node-box", prop: "decoration.color", key: "background" }));
    cur = ok(setInstanceOverride(cur, instanceId, "background", { tokenId: "tok_primary" }));
    expect(validateInvariants(cur)).toEqual([]);
    expect(setInstanceOverride(cur, instanceId, "background", { tokenId: "tok_gone" })).toMatchObject({ ok: false, error: { code: "invalid-reference" } });
  });
});

describe("component lifecycle", () => {
  it("rejects deleting a component that is in use, allows it after detaching", () => {
    const { doc, componentId, instanceId } = withCardComponent();
    expect(deleteComponent(doc, componentId)).toMatchObject({ ok: false, error: { code: "in-use" } });

    let cur = ok(exposeComponentProp(doc, componentId, { nodeId: "node-box-text", prop: "text", key: "title" }));
    cur = ok(setInstanceOverride(cur, instanceId, "title", "Detached text"));
    const detached = ok(detachInstance(cur, instanceId));
    expect(validateInvariants(detached)).toEqual([]);
    const copy = detached.screens[0].root.children[2].children[1];
    expect(copy.type).toBe("Container");
    expect(copy.id).not.toBe("node-box"); // fresh ids
    expect(copy.children[0].type === "Text" && copy.children[0].props.text).toBe("Detached text");

    const gone = ok(deleteComponent(detached, componentId));
    expect(gone.components).toEqual([]);
    expect(validateInvariants(gone)).toEqual([]);
  });

  it("renames, rejecting blanks and duplicates", () => {
    const { doc, componentId } = withCardComponent();
    const other = ok(createComponentFromNode(doc, "node-title", "Heading"));
    expect(renameComponent(other, componentId, "  ")).toMatchObject({ ok: false });
    expect(renameComponent(other, componentId, "heading")).toMatchObject({ ok: false });
    expect(getComponent(ok(renameComponent(other, componentId, "Panel")), componentId)?.name).toBe("Panel");
  });
});

describe("cycles", () => {
  const column = (id: string): WidgetNode => ({
    id,
    type: "Column",
    props: { mainAxisAlignment: "start", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 0 },
    children: [],
  });

  /** Components A and B (multi-child roots) with `B` already containing an instance of `A`. */
  function pair() {
    let doc = createSampleProject();
    doc = ok(insertNode(doc, { parentId: "node-root", node: column("col-a") }));
    doc = ok(insertNode(doc, { parentId: "node-root", node: column("col-b") }));
    doc = ok(createComponentFromNode(doc, "col-a", "A"));
    doc = ok(createComponentFromNode(doc, "col-b", "B"));
    const a = doc.components.find((c) => c.name === "A")?.id ?? "";
    const b = doc.components.find((c) => c.name === "B")?.id ?? "";
    doc = ok(insertNode(doc, { parentId: "col-b", node: createInstanceNode(a) })); // B → A
    return { doc, a, b };
  }

  it("allows a component to contain another, validly", () => {
    const { doc } = pair();
    expect(validateInvariants(doc)).toEqual([]);
    expect(findComponentCycle(doc)).toBeNull();
  });

  it("blocks inserting an instance of a component into itself or into a descendant", () => {
    const { doc, a, b } = pair();
    expect(insertNode(doc, { parentId: "col-a", node: createInstanceNode(a) })).toMatchObject({ ok: false, error: { code: "cycle" } });
    expect(insertNode(doc, { parentId: "col-a", node: createInstanceNode(b) })).toMatchObject({ ok: false, error: { code: "cycle" } });
  });

  it("blocks moving an instance into a component that it contains", () => {
    const { doc, b } = pair();
    const withStray = ok(insertNode(doc, { parentId: "node-root", node: createInstanceNode(b) }));
    const strayId = withStray.screens[0].root.children.at(-1)?.id ?? "";
    expect(moveNode(withStray, { nodeId: strayId, newParentId: "col-a", index: 0 })).toMatchObject({ ok: false, error: { code: "cycle" } });
  });

  it("detects cycles in imported documents", () => {
    const { doc, b } = pair();
    const raw = JSON.parse(JSON.stringify(serializeProject(doc))) as ProjectDocument;
    const aDef = raw.components.find((c) => c.name === "A");
    if (!aDef) throw new Error("missing A");
    aDef.root.children.push({ id: "nod_loop", type: "ComponentInstance", props: { componentId: b, overrides: {} }, children: [] } as WidgetNode);

    const parsed = parseProject(raw);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.some((e) => e.message.includes("circular component reference"))).toBe(true);
  });

  it("expands nested instances with prefixed ids", () => {
    const { doc, b } = pair();
    const withInstance = ok(insertNode(doc, { parentId: "node-root", node: createInstanceNode(b) }));
    const instanceId = withInstance.screens[0].root.children.at(-1)?.id ?? "";
    const expanded = expandInstances(withInstance, withInstance.screens[0].root);
    const resolved = expanded.children.at(-1);
    expect(resolved?.id).toBe(`${instanceId}::col-b`);
    const nestedId = resolved?.children[0].id ?? "";
    expect(nestedId.startsWith(`${instanceId}::`)).toBe(true);
    expect(nestedId.endsWith("::col-a")).toBe(true);
    expect(selectableNodeId(resolved?.children[0].id ?? "")).toBe(instanceId);
  });
});

describe("persistence", () => {
  it("round-trips components, parameters and overrides", () => {
    const { doc, componentId, instanceId } = withCardComponent();
    let cur = ok(exposeComponentProp(doc, componentId, { nodeId: "node-box-text", prop: "text", key: "title", label: "Title" }));
    cur = ok(setInstanceOverride(cur, instanceId, "title", "Persisted"));
    const parsed = parseProject(JSON.parse(JSON.stringify(serializeProject(cur))));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value).toEqual(cur);
  });

  it("rejects an instance of an unknown component and a stale override", () => {
    const { doc, componentId, instanceId } = withCardComponent();
    const raw = JSON.parse(JSON.stringify(serializeProject(doc))) as ProjectDocument;
    const inst = raw.screens[0].root.children[2].children[1];
    if (inst.type !== "ComponentInstance") throw new Error("expected instance");
    inst.props.overrides = { ghost: 1 };
    const stale = parseProject(raw);
    expect(stale.ok).toBe(false);
    inst.props.overrides = {};
    inst.props.componentId = "cmp_missing";
    const missing = parseProject(raw);
    expect(missing.ok).toBe(false);
    void componentId;
    void instanceId;
  });
});
