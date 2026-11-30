import { describe, expect, it } from "vitest";
import { generateDart } from "@/core/codegen/generate";
import { insertNode } from "@/core/commands";
import { createWidgetNode } from "./factory";
import { createStressProject } from "./stress";
import { getNodePath } from "./tree";
import { parseProject } from "./validate";

/** Thresholds are deliberately generous: they catch order-of-magnitude regressions, not machine-specific jitter. */
const LIMITS = { validate: 1000, codegen: 5000, insert: 400, lookup: 100 } as const;

describe("large document performance (500 nodes)", () => {
  const doc = createStressProject(500);
  expect(doc.screens[0].root.children).toHaveLength(500);

  it("validates, generates Dart and mutates within the documented thresholds", () => {
    let start = performance.now();
    const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
    const validateMs = performance.now() - start;
    expect(parsed.ok).toBe(true);
    expect(validateMs).toBeLessThan(LIMITS.validate);

    start = performance.now();
    const generated = generateDart(parsed.ok ? parsed.value : doc, { project: true });
    const codegenMs = performance.now() - start;
    expect(generated.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(codegenMs).toBeLessThan(LIMITS.codegen);

    start = performance.now();
    const result = insertNode(doc, { parentId: doc.screens[0].root.id, node: createWidgetNode("Text") });
    const insertMs = performance.now() - start;
    expect(result.ok).toBe(true);
    expect(insertMs).toBeLessThan(LIMITS.insert);

    start = performance.now();
    const target = doc.screens[0].root.children[499].id;
    const path = getNodePath(doc.screens[0].root, target);
    const lookupMs = performance.now() - start;
    expect(path).toHaveLength(2);
    expect(lookupMs).toBeLessThan(LIMITS.lookup);

    console.info(`[perf] 500 nodes: validate ${validateMs.toFixed(1)}ms, codegen ${codegenMs.toFixed(1)}ms, insert ${insertMs.toFixed(1)}ms, lookup ${lookupMs.toFixed(1)}ms`);
  });
});
