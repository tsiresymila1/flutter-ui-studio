import { describe, expect, it } from "vitest";
import { STARTER_KINDS, createStarterProject } from "./factory";
import { parseProject } from "./validate";
import { generateDart } from "@/core/codegen/generate";

describe("project starters", () => {
  it.each(STARTER_KINDS)("%s creates a valid, exportable project", (kind) => {
    const doc = createStarterProject("Starter", kind);
    const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
        if (!parsed.ok) console.error("STARTER", kind, JSON.stringify(parsed.errors));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(generateDart(parsed.value, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    }
  });
});
