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

/** Image bytes embedded in a project file, as base64 by asset id (the document itself only holds metadata). */
export type AssetFiles = Record<string, string>;

export function exportProjectFile(doc: ProjectDocument, assetFiles: AssetFiles = {}): { filename: string; content: string } {
  const body = serializeProject(doc) as Record<string, unknown>;
  const withAssets = Object.keys(assetFiles).length > 0 ? { ...body, assetFiles } : body;
  return { filename: `${slugify(doc.name)}${PROJECT_FILE_EXTENSION}`, content: `${JSON.stringify(withAssets, null, 2)}\n` };
}

export type ParsedProjectFile = ParseResult & { assetFiles?: AssetFiles };

/** Treats the file as untrusted: invalid JSON, wrong shape, and unsupported versions all return readable errors. */
export function parseProjectFile(text: string): ParsedProjectFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [{ path: "", message: `Invalid JSON: ${error instanceof Error ? error.message : "unreadable file"}` }] };
  }
  // `assetFiles` sits beside the document, not inside its schema: peel it off before validating the document.
  let assetFiles: AssetFiles | undefined;
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw) && "assetFiles" in raw) {
    const { assetFiles: embedded, ...rest } = raw as Record<string, unknown>;
    raw = rest;
    if (typeof embedded === "object" && embedded !== null && !Array.isArray(embedded)) {
      assetFiles = Object.fromEntries(Object.entries(embedded).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
    }
  }
  const parsed = parseProject(raw);
  return parsed.ok && assetFiles ? { ...parsed, assetFiles } : parsed;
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
