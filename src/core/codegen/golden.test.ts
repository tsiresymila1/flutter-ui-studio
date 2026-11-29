import { describe, expect, it } from "vitest";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { getWidgetDefinition } from "@/core/document";
import { parseProject } from "@/core/document/validate";
import { generateDart } from "./generate";

describe("golden Dart export", () => {
  it("keeps the showcase export stable", () => {
    const files = Object.fromEntries(generateDart(createShowcaseProject(), { project: true }).files.map((f) => [f.path, f.content]));
    expect(files["lib/main.dart"]).toMatchSnapshot();
    expect(files["lib/app.dart"]).toMatchSnapshot();
    expect(files["pubspec.yaml"]).toMatchSnapshot();
    expect(files["lib/features/home/presentation/home_screen.dart"]).toMatchSnapshot();
  });
});

describe("export round-trip", () => {
  it("keeps a project valid after generating, serializing and parsing it", () => {
    const doc = createShowcaseProject();
    const generated = generateDart(doc, { project: true });
    expect(generated.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const again = generateDart(parsed.value, { project: true });
      expect(Object.keys(Object.fromEntries(again.files.map((f) => [f.path, 1])))).toEqual(Object.keys(Object.fromEntries(generated.files.map((f) => [f.path, 1]))));
    }
  });

  it("round-trips a set of small randomized documents", () => {
    // Deterministic pseudo-random sequence: no flaky snapshots, but enough variety to catch broken nodes.
    let seed = 42;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483647) / 2147483647;
    const kinds = ["Text", "Button", "Container", "Row", "Column", "TextField", "Switch", "Card", "ListView", "AsyncBuilder"] as const;
    for (let i = 0; i < 12; i += 1) {
      const doc = createShowcaseProject();
      const screen = doc.screens[0];
      const kind = kinds[Math.floor(next() * kinds.length)];
      const defaults = getWidgetDefinition(kind).defaultProps();
      screen.root.children.push({ id: `fuzz-${i}`, type: kind, props: { ...defaults, ...(kind === "Text" ? { text: `fuzz ${i}` } : {}) }, children: [] } as never);
      const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
      expect(parsed.ok, `iteration ${i} (${kind})`).toBe(true);
      if (parsed.ok) expect(generateDart(parsed.value, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    }
  });
});
