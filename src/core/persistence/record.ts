import { parseProject, serializeProject, type ProjectDocument } from "@/core/document";
import type { LoadResult, ProjectMeta } from "./types";

/** One row per project: metadata and the serialized document live in the same record, so a write is atomic. */
export type ProjectRecord = ProjectMeta & { document: unknown };

export function toRecord(doc: ProjectDocument, now: string = new Date().toISOString()): ProjectRecord {
  return {
    id: doc.id,
    name: doc.name,
    createdAt: doc.createdAt,
    updatedAt: now,
    document: serializeProject({ ...doc, updatedAt: now }),
  };
}

export function toMeta({ id, name, createdAt, updatedAt }: ProjectRecord): ProjectMeta {
  return { id, name, createdAt, updatedAt };
}

export function fromRecord(record: ProjectRecord): LoadResult {
  const parsed = parseProject(record.document);
  return parsed.ok ? { ok: true, doc: parsed.value } : { ok: false, errors: parsed.errors };
}
