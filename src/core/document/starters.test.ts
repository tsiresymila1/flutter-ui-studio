import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STARTER_KINDS, createStarterProject } from "./factory";
import { parseProject } from "./validate";
import { generateDart } from "@/core/codegen/generate";

describe("project starters", () => {
  it("dumps every starter when STARTERS_DIR is set", () => {
    const out = process.env.STARTERS_DIR;
    if (!out) return;
    for (const kind of STARTER_KINDS) {
      const folder = join(out, kind);
      for (const file of generateDart(createStarterProject("Starter", kind), { project: true }).files) {
        const target = join(folder, file.path);
        mkdirSync(target.substring(0, target.lastIndexOf("/")), { recursive: true });
        writeFileSync(target, file.content);
      }
    }
  });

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
