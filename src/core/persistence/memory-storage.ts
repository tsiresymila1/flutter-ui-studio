import type { ProjectDocument } from "@/core/document";
import { fromRecord, toMeta, toRecord, type ProjectRecord } from "./record";
import type { LoadResult, ProjectMeta, ProjectStorage } from "./types";

/** In-memory adapter: used by tests and as the contract reference implementation. */
export class MemoryStorage implements ProjectStorage {
  readonly records = new Map<string, ProjectRecord>();

  async list(): Promise<ProjectMeta[]> {
    return [...this.records.values()].map(toMeta).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async load(id: string): Promise<LoadResult | null> {
    const record = this.records.get(id);
    return record ? fromRecord(record) : null;
  }
  async save(doc: ProjectDocument): Promise<void> {
    this.records.set(doc.id, toRecord(doc));
  }
  async delete(id: string): Promise<void> {
    this.records.delete(id);
  }
}
