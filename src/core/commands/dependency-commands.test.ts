import { describe, expect, it } from "vitest";
import { createProject, dependenciesOf, parseProject, validateInvariants, type ProjectDocument } from "@/core/document";
import { addFunction, removeDependency, setDependency, updateFunction } from "./index";
import { generateDart } from "@/core/codegen/generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const pubspec = (doc: ProjectDocument) => generateDart(doc, { project: true }).files.find((f) => f.path === "pubspec.yaml")?.content ?? "";

describe("dependency commands", () => {
  it("adds, changes (coalesced) and removes a package", () => {
    let doc = ok(setDependency(createProject("D"), { name: "intl", version: "^0.19.0" }));
    expect(dependenciesOf(doc)).toEqual([{ name: "intl", version: "^0.19.0" }]);
    const r = setDependency(doc, { name: "intl", version: ">=0.18.0 <1.0.0" });
    expect(r).toMatchObject({ ok: true, meta: { coalesceKey: "dep:intl" } });
    doc = ok(r);
    expect(dependenciesOf(doc)).toHaveLength(1);
    doc = ok(removeDependency(doc, "intl"));
    expect(doc.dependencies).toBeUndefined();
  });

  it("defaults to any and refuses bad names, managed packages and bad constraints", () => {
    expect(dependenciesOf(ok(setDependency(createProject("D"), { name: "uuid" })))[0].version).toBe("any");
    for (const name of ["Bad-Name", "1x", "go_router", "flutter"]) expect(setDependency(createProject("D"), { name, version: "^1.0.0" }).ok).toBe(false);
    for (const version of ["1.2", "^1", "latest", "^1.0.0 ^2.0.0"]) expect(setDependency(createProject("D"), { name: "uuid", version }).ok).toBe(false);
    expect(removeDependency(createProject("D"), "nope").ok).toBe(false);
  });

  it("round-trips through parse and flags a duplicate name", () => {
    const doc = ok(setDependency(createProject("D"), { name: "intl", version: "^0.19.0" }));
    const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
    expect(parsed.ok).toBe(true);
    const dup = { ...doc, dependencies: [...dependenciesOf(doc), { name: "intl", version: "any" }] };
    expect(validateInvariants(dup).some((i) => i.path === "dependencies[1].name")).toBe(true);
    expect(parseProject({ ...JSON.parse(JSON.stringify(doc)), dependencies: [{ name: "intl", version: "nope" }] }).ok).toBe(false);
  });

  it("writes declared packages into pubspec.yaml; a declared constraint wins over the `any` of an imported package", () => {
    let doc = ok(setDependency(createProject("D"), { name: "intl", version: "^0.19.0" }));
    doc = ok(addFunction(doc, { name: "fetchIt", imports: ["package:http/http.dart", "package:intl/intl.dart"] }));
    doc = ok(updateFunction(doc, doc.functions?.[0].id ?? "", { body: "return;" }));
    const lines = pubspec(doc);
    expect(lines).toContain("  intl: ^0.19.0\n");
    expect(lines).toContain("  http: any\n");
    expect(lines.match(/intl:/g)).toHaveLength(1);
    expect(pubspec(createProject("E"))).not.toContain("intl");
  });
});
