import { describe, expect, it } from "vitest";
import {
  collectNodeIds,
  createProject,
  createSampleProject,
  createWidgetNode,
  getNodePath,
  getWidgetDefinition,
  listWidgetDefinitions,
  locateNode,
  parseProject,
  regenerateIds,
  serializeProject,
  type ProjectDocument,
} from "./index";

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function errorsOf(raw: unknown) {
  const res = parseProject(raw);
  if (res.ok) throw new Error("expected failure");
  return res.errors;
}

describe("parseProject", () => {
  it("parses the sample fixture and a freshly created project", () => {
    expect(parseProject(createSampleProject()).ok).toBe(true);
    expect(parseProject(createProject("New")).ok).toBe(true);
  });

  it("rejects non-objects and missing/unsupported schema versions", () => {
    expect(errorsOf(null)[0].message).toMatch(/project object/);
    expect(errorsOf({})[0].path).toBe("schemaVersion");
    expect(errorsOf({ ...createSampleProject(), schemaVersion: 2 })[0].message).toMatch(/unsupported schema version 2/);
  });

  it("reports path-addressed errors for bad props", () => {
    const raw = clone(createSampleProject()) as ProjectDocument;
    (raw.screens[0].root.children[1] as { props: { padding: { top: number } } }).props.padding.top = -4;
    const errors = errorsOf(raw);
    expect(errors[0].path).toBe("screens[0].root.children[1].props.padding.top");
  });

  it("rejects unknown prop keys on a known widget instead of dropping them", () => {
    const raw = clone(createSampleProject());
    (raw.screens[0].root.children[0] as { props: Record<string, unknown> }).props.bogus = 1;
    const errors = errorsOf(raw);
    expect(errors.some((e) => e.path.endsWith("props") && /bogus/.test(e.message))).toBe(true);
  });

  it("rejects child arity violations and disallowed parents", () => {
    const raw = clone(createSampleProject());
    const text = raw.screens[0].root.children[0] as { children: unknown[] };
    text.children.push(createWidgetNode("Text"));
    expect(errorsOf(raw).some((e) => /cannot have children/.test(e.message))).toBe(true);

    const raw2 = clone(createSampleProject());
    const pad = raw2.screens[0].root.children[1] as { children: unknown[] };
    pad.children.push(createWidgetNode("Text"));
    expect(errorsOf(raw2).some((e) => /at most one child/.test(e.message))).toBe(true);
  });

  it("rejects duplicate IDs and dangling token references", () => {
    const raw = clone(createSampleProject());
    raw.screens[0].root.children[0].id = "node-root";
    expect(errorsOf(raw).some((e) => /duplicate id/.test(e.message))).toBe(true);

    const raw2 = clone(createSampleProject());
    raw2.theme.colors = [];
    expect(errorsOf(raw2).some((e) => /unknown color token/.test(e.message))).toBe(true);
  });

  it("preserves unknown widget types losslessly (including children)", () => {
    const raw = clone(createSampleProject()) as unknown as {
      screens: { root: { children: unknown[] } }[];
    };
    const unknownNode = {
      id: "node-future",
      type: "HoloGrid",
      props: { density: 3 },
      futureKey: { a: [1, 2] },
      editor: { name: "Hologram" },
      children: [{ id: "node-future-child", type: "Text", props: { text: "kept" }, children: [] }],
    };
    raw.screens[0].root.children.push(unknownNode);

    const parsed = parseProject(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const loc = locateNode(parsed.value.screens[0].root, "node-future");
    expect(loc?.node.type).toBe("Unsupported");
    expect(serializeProject(parsed.value)).toEqual(raw);
  });

  it("round-trips the sample through serialize + parse", () => {
    const doc = createSampleProject();
    const again = parseProject(serializeProject(doc));
    expect(again.ok && again.value).toEqual(doc);
  });
});

describe("widget registry", () => {
  it("generates defaults without shared mutable objects", () => {
    const a = createWidgetNode("Padding");
    const b = createWidgetNode("Padding");
    expect(a.props).toEqual(b.props);
    expect(a.props).not.toBe(b.props);
    expect(a.props.padding).not.toBe(b.props.padding);
    expect(a.id).not.toBe(b.id);
  });

  it("every default props object satisfies its own schema", () => {
    for (const def of listWidgetDefinitions()) {
      expect(def.propsSchema.safeParse(def.defaultProps()).success, def.type).toBe(true);
    }
  });

  it("declares child rules", () => {
    expect(getWidgetDefinition("Text").childRule).toBe("none");
    expect(getWidgetDefinition("Column").childRule).toBe("multi");
    expect(getWidgetDefinition("Padding").childRule).toBe("single");
  });
});

describe("tree utilities", () => {
  it("locates nodes, paths, and parents", () => {
    const root = createSampleProject().screens[0].root;
    expect(getNodePath(root, "node-box-text")).toEqual(["node-root", "node-row", "node-box", "node-box-text"]);
    const loc = locateNode(root, "node-btn");
    expect(loc?.parent?.id).toBe("node-pad");
    expect(locateNode(root, "missing")).toBeNull();
  });

  it("regenerateIds gives every node a new unique ID without mutating the input", () => {
    const root = createSampleProject().screens[0].root;
    const before = collectNodeIds(root);
    const copy = regenerateIds(root);
    const after = collectNodeIds(copy);
    expect(after).toHaveLength(before.length);
    expect(new Set(after).size).toBe(after.length);
    expect(after.some((id) => before.includes(id))).toBe(false);
    expect(collectNodeIds(root)).toEqual(before);
  });
});
