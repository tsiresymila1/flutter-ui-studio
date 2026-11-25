import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { ProjectDocument } from "@/core/document";
import { fromRecord, toMeta, toRecord, type ProjectRecord } from "./record";
import { StorageError, type LoadResult, type ProjectMeta, type ProjectStorage } from "./types";

interface StudioDB extends DBSchema {
  projects: { key: string; value: ProjectRecord };
}

const DB_NAME = "flutter-ui-studio";
const DB_VERSION = 1;

function describe(error: unknown): string {
  if (error instanceof DOMException && (error.name === "QuotaExceededError" || error.code === 22)) {
    return "Browser storage is full. Export your project as JSON and free some space.";
  }
  if (error instanceof Error && error.message) return `Could not access local storage: ${error.message}`;
  return "Could not access local storage.";
}

export class IdbStorage implements ProjectStorage {
  private dbPromise: Promise<IDBPDatabase<StudioDB>> | null = null;

  constructor(private readonly dbName = DB_NAME) {}

  private db(): Promise<IDBPDatabase<StudioDB>> {
    this.dbPromise ??= openDB<StudioDB>(this.dbName, DB_VERSION, {
      upgrade(db) {
        db.createObjectStore("projects", { keyPath: "id" });
      },
    });
    return this.dbPromise;
  }

  private async run<T>(op: (db: IDBPDatabase<StudioDB>) => Promise<T>): Promise<T> {
    try {
      return await op(await this.db());
    } catch (error) {
      this.dbPromise = null; // allow a fresh attempt next time
      throw new StorageError(describe(error), error);
    }
  }

  list(): Promise<ProjectMeta[]> {
    return this.run(async (db) => (await db.getAll("projects")).map(toMeta).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
  }

  load(id: string): Promise<LoadResult | null> {
    return this.run(async (db) => {
      const record = await db.get("projects", id);
      return record ? fromRecord(record) : null;
    });
  }

  save(doc: ProjectDocument): Promise<void> {
    return this.run(async (db) => {
      await db.put("projects", toRecord(doc));
    });
  }

  delete(id: string): Promise<void> {
    return this.run((db) => db.delete("projects", id));
  }
}
