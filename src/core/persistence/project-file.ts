import { createId, parseProject, serializeProject, type ParseResult, type ProjectDocument } from "@/core/document";

export const PROJECT_FILE_EXTENSION = ".flutter-ui-studio.json";

export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-");
  return slug || "project";
}

export function exportProjectFile(doc: ProjectDocument): { filename: string; content: string } {
  return { filename: `${slugify(doc.name)}${PROJECT_FILE_EXTENSION}`, content: `${JSON.stringify(serializeProject(doc), null, 2)}\n` };
}

/** Treats the file as untrusted: invalid JSON, wrong shape, and unsupported versions all return readable errors. */
export function parseProjectFile(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [{ path: "", message: `Invalid JSON: ${error instanceof Error ? error.message : "unreadable file"}` }] };
  }
  return parseProject(raw);
}

/** "Name", "Name (2)", "Name (3)"… so an import never collides with an existing project name. */
export function uniqueProjectName(name: string, existing: readonly string[]): string {
  const taken = new Set(existing.map((n) => n.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let i = 2; ; i += 1) {
    const candidate = `${name} (${i})`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/** Prepares an imported document for storage as a *new* project (never overwrites an existing one). */
export function prepareImport(doc: ProjectDocument, existing: readonly { id: string; name: string }[]): ProjectDocument {
  const idTaken = existing.some((p) => p.id === doc.id);
  return {
    ...doc,
    id: idTaken ? createId("project") : doc.id,
    name: uniqueProjectName(doc.name, existing.map((p) => p.name)),
  };
}
