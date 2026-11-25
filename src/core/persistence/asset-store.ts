import { openDB, type DBSchema, type IDBPDatabase } from "idb";

/** Binary storage for imported images. The project document only holds metadata; bytes are keyed by project + asset id. */
export interface AssetStore {
  put(projectId: string, assetId: string, blob: Blob): Promise<void>;
  get(projectId: string, assetId: string): Promise<Blob | null>;
  delete(projectId: string, assetId: string): Promise<void>;
  /** Removes every asset of a project (when the project is deleted). */
  deleteProject(projectId: string): Promise<void>;
}

const key = (projectId: string, assetId: string) => `${projectId}/${assetId}`;

export class MemoryAssetStore implements AssetStore {
  private readonly blobs = new Map<string, Blob>();
  async put(projectId: string, assetId: string, blob: Blob) {
    this.blobs.set(key(projectId, assetId), blob);
  }
  async get(projectId: string, assetId: string) {
    return this.blobs.get(key(projectId, assetId)) ?? null;
  }
  async delete(projectId: string, assetId: string) {
    this.blobs.delete(key(projectId, assetId));
  }
  async deleteProject(projectId: string) {
    for (const k of [...this.blobs.keys()]) if (k.startsWith(`${projectId}/`)) this.blobs.delete(k);
  }
}

interface AssetsDB extends DBSchema {
  blobs: { key: string; value: { key: string; projectId: string; blob: Blob }; indexes: { projectId: string } };
}

/** Separate database from the projects so the project schema/version is untouched. */
export class IdbAssetStore implements AssetStore {
  private dbPromise: Promise<IDBPDatabase<AssetsDB>> | null = null;

  constructor(private readonly dbName = "flutter-ui-studio-assets") {}

  private db() {
    this.dbPromise ??= openDB<AssetsDB>(this.dbName, 1, {
      upgrade(db) {
        const store = db.createObjectStore("blobs", { keyPath: "key" });
        store.createIndex("projectId", "projectId");
      },
    });
    return this.dbPromise;
  }

  async put(projectId: string, assetId: string, blob: Blob) {
    await (await this.db()).put("blobs", { key: key(projectId, assetId), projectId, blob });
  }
  async get(projectId: string, assetId: string) {
    return (await (await this.db()).get("blobs", key(projectId, assetId)))?.blob ?? null;
  }
  async delete(projectId: string, assetId: string) {
    await (await this.db()).delete("blobs", key(projectId, assetId));
  }
  async deleteProject(projectId: string) {
    const db = await this.db();
    const tx = db.transaction("blobs", "readwrite");
    for (const k of await tx.store.index("projectId").getAllKeys(projectId)) await tx.store.delete(k);
    await tx.done;
  }
}
