import { describe, expect, it } from "vitest";
import { createProject } from "./factory";
import { parseProject } from "./validate";

describe("schema migration", () => {
  it("accepts current projects unchanged", () => {
    const doc = createProject("Current");
    const result = parseProject(JSON.parse(JSON.stringify(doc)));
    expect(result.ok).toBe(true);
  });

  it("upgrades an unversioned project to v1 by filling the v1 arrays", () => {
    const doc = JSON.parse(JSON.stringify(createProject("Old"))) as Record<string, unknown>;
    delete doc.schemaVersion;
    delete doc.components;
    delete doc.assets;
    delete doc.functions;
    const result = parseProject(doc);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.schemaVersion).toBe(1);
      expect(result.value.components).toEqual([]);
      expect(result.value.assets).toEqual([]);
      expect(result.value.functions).toEqual([]);
    }
  });

  it("refuses an invalid or future version", () => {
    const doc = JSON.parse(JSON.stringify(createProject("Future"))) as Record<string, unknown>;
    expect(parseProject({ ...doc, schemaVersion: "1" }).ok).toBe(false);
    expect(parseProject({ ...doc, schemaVersion: 99 }).ok).toBe(false);
  });
});
