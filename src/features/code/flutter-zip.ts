import type { ProjectDocument } from "@/core/document";
import { getAssetStore } from "@/features/projects/asset-service";
import { createZip, type ZipEntry } from "@/shared/zip";
import { buildDartExport, type DartExport } from "./useDartExport";

export type FlutterZip = { bytes: Uint8Array; export: DartExport; missingAssets: string[] };

/** Every generated file plus the image files they reference, as one zip. Assets whose bytes are gone are reported, not guessed. */
export async function buildFlutterZip(doc: ProjectDocument): Promise<FlutterZip> {
  const result = buildDartExport(doc);
  const entries: ZipEntry[] = result.files.map((f) => ({ path: f.path, data: f.content }));
  const missingAssets: string[] = [];
  for (const asset of result.assets) {
    const blob = await getAssetStore().get(doc.id, asset.assetId).catch(() => null);
    if (blob) entries.push({ path: asset.path, data: new Uint8Array(await blob.arrayBuffer()) });
    else missingAssets.push(asset.path);
  }
  return { bytes: createZip(entries), export: result, missingAssets };
}

/** Base64 of every stored image of the project, for the JSON project file. */
export async function collectAssetFiles(doc: ProjectDocument): Promise<Record<string, string>> {
  const { blobToBase64 } = await import("@/shared/base64");
  const out: Record<string, string> = {};
  for (const asset of doc.assets) {
    const blob = await getAssetStore().get(doc.id, asset.id).catch(() => null);
    if (blob) out[asset.id] = await blobToBase64(blob);
  }
  return out;
}
