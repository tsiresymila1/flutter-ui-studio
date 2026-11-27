import { produce } from "immer";
import { DEPENDENCY_LIMIT, dependenciesOf, dependencyNameError, dependencyVersionError, type ProjectDocument } from "@/core/document";
import { fail, succeed, type CommandResult } from "./result";

/** Adds a package, or changes its constraint when it is already listed. */
export function setDependency(doc: ProjectDocument, args: { name: string; version?: string }): CommandResult {
  const name = args.name.trim();
  const version = (args.version ?? "any").trim() || "any";
  const bad = dependencyNameError(name) ?? dependencyVersionError(version);
  if (bad) return fail("invalid-props", bad);
  const existing = dependenciesOf(doc).some((d) => d.name === name);
  if (!existing && dependenciesOf(doc).length >= DEPENDENCY_LIMIT) return fail("invalid-props", `At most ${DEPENDENCY_LIMIT} packages`);
  const next = produce(doc, (d) => {
    const list = d.dependencies ?? [];
    const found = list.find((x) => x.name === name);
    if (found) found.version = version;
    else list.push({ name, version });
    d.dependencies = list;
  });
  return succeed(next, { label: existing ? "Edit package" : "Add package", coalesceKey: `dep:${name}` });
}

export function removeDependency(doc: ProjectDocument, name: string): CommandResult {
  if (!dependenciesOf(doc).some((d) => d.name === name)) return fail("not-found", "Package not found");
  return succeed(
    produce(doc, (d) => {
      const rest = (d.dependencies ?? []).filter((x) => x.name !== name);
      if (rest.length > 0) d.dependencies = rest;
      else delete d.dependencies;
    }),
    { label: "Remove package" },
  );
}
