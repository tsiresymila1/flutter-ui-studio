import { addAsset, ASSET_MAX_BYTES, deleteAsset } from "@/core/commands";
import { createId, IMAGE_MIME_TYPES } from "@/core/document";
import { IdbAssetStore, type AssetStore } from "@/core/persistence";
import { useEditorStore } from "@/features/editor/store";

let store: AssetStore | null = null;

/** Lazily creates the browser IndexedDB asset store. Tests inject their own with `setAssetStore`. */
export function getAssetStore(): AssetStore {
  store ??= new IdbAssetStore();
  return store;
}

export function setAssetStore(next: AssetStore | null): void {
  store = next;
}

/** Natural pixel size of an image blob, or `null` when the browser cannot decode it. */
async function measure(blob: Blob): Promise<{ width: number; height: number } | null> {
  if (typeof createImageBitmap !== "function") return null;
  try {
    const bitmap = await createImageBitmap(blob);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return null;
  }
}

/** Validates, stores the bytes, then records the asset through an undoable command. Returns an error message or `null`. */
export async function importImageFile(file: File): Promise<string | null> {
  const editor = useEditorStore.getState();
  if (!(IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) return `"${file.name}" is not a PNG, JPEG, WebP or GIF image.`;
  if (file.size > ASSET_MAX_BYTES) return `"${file.name}" is larger than ${ASSET_MAX_BYTES / 1024 / 1024} MB.`;
  const size = await measure(file);
  if (!size && typeof createImageBitmap === "function") return `"${file.name}" could not be read as an image.`;
  const id = createId("asset");
  const projectId = editor.history.present.id;
  await getAssetStore().put(projectId, id, file);
  const result = editor.run((doc) => addAsset(doc, { id, name: file.name, mimeType: file.type, byteSize: file.size, ...(size ?? {}) }));
  if (!result.ok) {
    await getAssetStore().delete(projectId, id);
    return result.error.message;
  }
  return null;
}

/** Deletes the metadata through a command; the bytes stay in the store so that undo can bring the asset back. */
export function removeAsset(id: string) {
  return useEditorStore.getState().run((doc) => deleteAsset(doc, id));
}
