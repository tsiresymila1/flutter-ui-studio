import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { createProject, createSampleProject, parseProject, serializeProject } from "@/core/document";
import { IdbStorage } from "./idb-storage";
import { MemoryStorage } from "./memory-storage";
import { exportProjectFile, parseProjectFile, prepareImport, slugify, uniqueProjectName } from "./project-file";
import type { ProjectStorage } from "./types";

function contract(name: string, make: () => ProjectStorage) {
  describe(`${name} storage contract`, () => {
    let storage: ProjectStorage;
    beforeEach(() => {
      storage = make();
    });

    it("saves, lists (newest first), loads and deletes", async () => {
      const a = createProject("A");
      const b = createProject("B");
      await storage.save(a);
      await new Promise((r) => setTimeout(r, 5));
      await storage.save(b);
      expect((await storage.list()).map((m) => m.name)).toEqual(["B", "A"]);

      const loaded = await storage.load(a.id);
      expect(loaded?.ok && loaded.doc.name).toBe("A");
      expect(await storage.load("missing")).toBeNull();

      await storage.delete(a.id);
      expect((await storage.list()).map((m) => m.name)).toEqual(["B"]);
    });

    it("round-trips a full document and validates on load", async () => {
      const doc = createSampleProject();
      await storage.save(doc);
      const loaded = await storage.load(doc.id);
      if (!loaded?.ok) throw new Error("expected ok");
      expect({ ...loaded.doc, updatedAt: "" }).toEqual({ ...doc, updatedAt: "" });
    });

    it("save overwrites by id and updates metadata with the document", async () => {
      const doc = createProject("Before");
      await storage.save(doc);
      await storage.save({ ...doc, name: "After" });
      const list = await storage.list();
      expect(list).toHaveLength(1);
      expect(list[0].name).toBe("After");
    });
  });
}

contract("memory", () => new MemoryStorage());
let n = 0;
contract("IndexedDB", () => new IdbStorage(`test-db-${(n += 1)}`));

describe("corrupted data", () => {
  it("reports validation errors instead of throwing or returning bad data", async () => {
    const storage = new MemoryStorage();
    const doc = createProject("Broken");
    await storage.save(doc);
    const record = storage.records.get(doc.id);
    if (!record) throw new Error("missing");
    (record.document as { screens: unknown }).screens = "nope";
    const res = await storage.load(doc.id);
    expect(res && !res.ok && res.errors.length).toBeGreaterThan(0);
  });
});

describe("project files", () => {
  it("round-trips export → import losslessly", () => {
    const doc = createSampleProject();
    const { filename, content } = exportProjectFile(doc);
    expect(filename).toBe("sample-project.flutter-ui-studio.json");
    const parsed = parseProjectFile(content);
    expect(parsed.ok && parsed.value).toEqual(doc);
  });

  it("returns helpful errors for invalid JSON, wrong shape and newer versions", () => {
    const bad = parseProjectFile("{ not json");
    expect(!bad.ok && bad.errors[0].message).toMatch(/Invalid JSON/);
    const shape = parseProjectFile('{"schemaVersion":1}');
    expect(shape.ok).toBe(false);
    const future = parseProjectFile(JSON.stringify({ ...(serializeProject(createSampleProject()) as object), schemaVersion: 9 }));
    expect(!future.ok && future.errors[0].message).toMatch(/unsupported schema version 9/);
  });

  it("never overwrites: assigns a new id and a unique name on collision", () => {
    const doc = createSampleProject();
    const prepared = prepareImport(doc, [{ id: doc.id, name: doc.name }]);
    expect(prepared.id).not.toBe(doc.id);
    expect(prepared.name).toBe("Sample project (2)");
    expect(parseProject(JSON.parse(JSON.stringify(prepared))).ok).toBe(true);
    expect(prepareImport(doc, []).id).toBe(doc.id);
  });

  it("builds unique names and safe slugs", () => {
    expect(uniqueProjectName("X", ["x", "X (2)"])).toBe("X (3)");
    expect(slugify("Ünïcode / Name!")).toBe("unicode-name");
    expect(slugify("???")).toBe("project");
  });
});

