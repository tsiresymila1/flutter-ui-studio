import type { ProjectDocument } from "@/core/document";
import { serializeProject } from "@/core/document";
import { buildDartExport } from "@/features/code/useDartExport";
import { getAssetStore } from "@/features/projects/asset-service";
import { blobToBase64 } from "@/shared/base64";
import type { PushFile } from "./api";

export type PushPlan = { files: PushFile[]; errors: number; missingAssets: string[] };

/**
 * Everything a push writes: the generated Flutter project, its images, and `.studio/project.json` (the project document, so the
 * repository can be reopened in the studio). Images whose bytes are gone from this browser are reported, not guessed.
 */
export async function buildPushFiles(doc: ProjectDocument): Promise<PushPlan> {
  const result = buildDartExport(doc);
  const files: PushFile[] = result.files.map((f) => ({ path: f.path, content: f.content, encoding: "utf8" }));
  const missingAssets: string[] = [];
  for (const asset of result.assets) {
    const blob = await getAssetStore().get(doc.id, asset.assetId).catch(() => null);
    if (blob) files.push({ path: asset.path, content: await blobToBase64(blob), encoding: "base64" });
    else missingAssets.push(asset.path);
  }
  files.push({ path: ".studio/project.json", content: `${JSON.stringify(serializeProject(doc), null, 2)}\n`, encoding: "utf8" });
  return { files, errors: result.allDiagnostics.filter((d) => d.severity === "error").length, missingAssets };
}
