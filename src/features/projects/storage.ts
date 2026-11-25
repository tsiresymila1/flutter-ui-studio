import { IdbStorage, type ProjectStorage } from "@/core/persistence";

let storage: ProjectStorage | null = null;

/** Lazily creates the browser IndexedDB adapter. Tests inject their own with `setStorage`. */
export function getStorage(): ProjectStorage {
  storage ??= new IdbStorage();
  return storage;
}

export function setStorage(next: ProjectStorage | null): void {
  storage = next;
}
