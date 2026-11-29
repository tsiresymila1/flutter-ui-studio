import { describe, expect, it } from "vitest";
import {
  collectNodeIds,
  createProject,
  createSampleProject,
  createWidgetNode,
  getNodePath,
  getWidgetDefinition,
  hexOpacity,
  hexWithOpacity,
  listLibraryDefinitions,
  propsSchemas,
  locateNode,
  parseProject,
  regenerateIds,
  serializeProject,
  type ProjectDocument,
} from "./index";

describe("color opacity", () => {
  it("converts between percent and #AARRGGBB", () => {
    expect(hexOpacity("#FF0000")).toBe(100);
    expect(hexOpacity("#80FF0000")).toBe(50);
    expect(hexWithOpacity("#FF0000", 50)).toBe("#80FF0000");
    expect(hexWithOpacity("#80FF0000", 100)).toBe("#FF0000");
    expect(hexWithOpacity("#80FF0000", 0)).toBe("#00FF0000");
    expect(hexWithOpacity("#ff0000", 200)).toBe("#FF0000");
  });
});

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

  it("rejects non-objects and unsupported schema versions, and migrates unversioned ones", () => {
    expect(errorsOf(null)[0].message).toMatch(/project object/);
    expect(errorsOf({ ...createSampleProject(), schemaVersion: "1" })[0].path).toBe("schemaVersion");
    expect(errorsOf({ ...createSampleProject(), schemaVersion: 2 })[0].message).toMatch(/unsupported schema version 2/);
    const old = clone(createSampleProject()) as Record<string, unknown>;
    delete old.schemaVersion;
    expect(parseProject(old).ok).toBe(true);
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
    // ComponentInstance needs a real componentId, so it is not part of the droppable library.
    for (const def of listLibraryDefinitions()) {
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

describe("Flutter constructor assertions", () => {
  it("rejects shape: circle together with borderRadius", () => {
    expect(propsSchemas.Container.safeParse({ decoration: { shape: "circle", borderRadius: 4 } }).success).toBe(false);
    expect(propsSchemas.Container.safeParse({ decoration: { shape: "circle" } }).success).toBe(true);
  });

  it("requires a decoration for clipBehavior other than none", () => {
    expect(propsSchemas.Container.safeParse({ clipBehavior: "hardEdge" }).success).toBe(false);
    expect(propsSchemas.Container.safeParse({ clipBehavior: "none" }).success).toBe(true);
    expect(propsSchemas.Container.safeParse({ clipBehavior: "hardEdge", decoration: { color: { hex: "#FFFFFF" } } }).success).toBe(true);
  });

  it("enforces TextField obscureText/maxLines and minLines/maxLines rules", () => {
    const base = { border: "outline", filled: false, obscureText: false, enabled: true };
    expect(propsSchemas.TextField.safeParse({ ...base, obscureText: true, maxLines: 3 }).success).toBe(false);
    expect(propsSchemas.TextField.safeParse({ ...base, obscureText: true }).success).toBe(true);
    expect(propsSchemas.TextField.safeParse({ ...base, minLines: 4, maxLines: 2 }).success).toBe(false);
    expect(propsSchemas.TextField.safeParse({ ...base, minLines: 2, maxLines: 4 }).success).toBe(true);
  });

  it("accepts per-corner radii and rejects negative ones", () => {
    const radius = { topLeft: 1, topRight: 2, bottomRight: 3, bottomLeft: 4 };
    expect(propsSchemas.Card.safeParse({ borderRadius: radius }).success).toBe(true);
    expect(propsSchemas.Card.safeParse({ borderRadius: { ...radius, topLeft: -1 } }).success).toBe(false);
  });

  it("keeps documents written before these props existed valid", () => {
    expect(propsSchemas.Container.safeParse({ width: 100, height: 100, decoration: { color: { hex: "#E0E0E0" }, borderRadius: 8 } }).success).toBe(true);
    expect(propsSchemas.Button.safeParse({ label: "Go", variant: "filled", enabled: true }).success).toBe(true);
    expect(propsSchemas.Text.safeParse({ text: "Hi", style: { fontSize: 12 } }).success).toBe(true);
  });
});

describe("starter project", () => {
  it("starts with Flutter's blue Material 3 theme and is a valid project", async () => {
    const { createStarterProject, validateInvariants, DEFAULT_SEED_COLOR } = await import("./index");
    const doc = createStarterProject("New");
    expect(doc.theme.app).toEqual({ seedColor: DEFAULT_SEED_COLOR, themeMode: "system", useMaterial3: true });
    expect(DEFAULT_SEED_COLOR).toBe("#2196F3");
    expect(validateInvariants(doc)).toEqual([]);
  });
});
