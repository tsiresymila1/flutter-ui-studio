import type { ProjectDocument, ValidationIssue } from "@/core/document";

export type ProjectMeta = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
};

export type LoadResult =
  | { ok: true; doc: ProjectDocument }
  /** The stored record exists but is corrupted or from an unsupported version. */
  | { ok: false; errors: ValidationIssue[] };

/** Storage contract. Kept abstract so a cloud adapter can be added later without touching the editor. */
export interface ProjectStorage {
  list(): Promise<ProjectMeta[]>;
  /** Returns `null` if no project has this id. Always validates (and migrates) stored data. */
  load(id: string): Promise<LoadResult | null>;
  /** Atomically writes metadata and document. Rejects with a user-readable error on failure. */
  save(doc: ProjectDocument): Promise<void>;
  delete(id: string): Promise<void>;
}

export class StorageError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = "StorageError";
  }
}
