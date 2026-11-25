import { produce } from "immer";
import { IMAGE_MIME_TYPES, nodeReferences, walkProjectNodes, type AssetDefinition, type ProjectDocument } from "@/core/document";
import { fail, succeed, type CommandResult } from "./result";

/** Largest image accepted (bytes); keeps IndexedDB, JSON export and the canvas responsive. */
export const ASSET_MAX_BYTES = 8 * 1024 * 1024;

const cleanName = (name: string) => name.trim();

/** `name`, or `name 2`, `name 3`… so that asset names stay distinguishable in the panel and as file names. */
export function uniqueAssetName(doc: ProjectDocument, name: string): string {
  const taken = new Set(doc.assets.map((a) => a.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let i = 2; ; i += 1) {
    const candidate = `${stem} ${i}${ext}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/** Registers an imported image. The bytes live in the asset store under `asset.id`; the document only holds metadata. */
export function addAsset(doc: ProjectDocument, asset: AssetDefinition): CommandResult {
  const name = cleanName(asset.name);
  if (!name) return fail("invalid-props", "An asset needs a name");
  if (!(IMAGE_MIME_TYPES as readonly string[]).includes(asset.mimeType)) return fail("invalid-props", `Unsupported image type "${asset.mimeType}". Use PNG, JPEG, WebP or GIF.`);
  if (asset.byteSize > ASSET_MAX_BYTES) return fail("invalid-props", `Image is larger than ${ASSET_MAX_BYTES / 1024 / 1024} MB`);
  if (doc.assets.some((a) => a.id === asset.id)) return fail("duplicate-id", "An asset with this id already exists");
  const finalName = uniqueAssetName(doc, name);
  const next = produce(doc, (d) => void d.assets.push({ ...asset, name: finalName }));
  return succeed(next, { label: `Import ${finalName}` });
}

export function renameAsset(doc: ProjectDocument, id: string, name: string): CommandResult {
  if (!doc.assets.some((a) => a.id === id)) return fail("not-found", "Asset not found");
  const trimmed = cleanName(name);
  if (!trimmed) return fail("invalid-props", "An asset needs a name");
  if (doc.assets.some((a) => a.id !== id && a.name.toLowerCase() === trimmed.toLowerCase())) return fail("invalid-props", `An asset named "${trimmed}" already exists`);
  const next = produce(doc, (d) => {
    const asset = d.assets.find((a) => a.id === id);
    if (asset) asset.name = trimmed;
  });
  return succeed(next, { label: "Rename asset", coalesceKey: `asset-name:${id}` });
}

export function countAssetUsages(doc: ProjectDocument, id: string): number {
  let count = 0;
  walkProjectNodes(doc, (node) => {
    if (nodeReferences(node).assetIds.includes(id)) count += 1;
  });
  return count;
}

/** Refuses while a widget uses the asset (clear or change those images first). */
export function deleteAsset(doc: ProjectDocument, id: string): CommandResult {
  const asset = doc.assets.find((a) => a.id === id);
  if (!asset) return fail("not-found", "Asset not found");
  const used = countAssetUsages(doc, id);
  if (used > 0) return fail("in-use", `"${asset.name}" is used by ${used} image${used === 1 ? "" : "s"}; change or remove those first`);
  const next = produce(doc, (d) => void (d.assets = d.assets.filter((a) => a.id !== id)));
  return succeed(next, { label: `Delete ${asset.name}` });
}
