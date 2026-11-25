import { generateDart, type ExportFile } from "@/core/codegen";
import type { ProjectDocument } from "@/core/document";

/** Images bigger than this stay out of the preview (the source travels through `postMessage` and the editor). */
export const PREVIEW_ASSET_BYTES_LIMIT = 256 * 1024;

const IMPORT_LINE = /^import\s+'([^']+)';\s*$/;

/**
 * Merges the generated files into one `main.dart` for DartPad, which runs a single file: imports are collected at
 * the top, relative imports dropped, and per-file private names (`_rows1`) are renamed so files cannot collide.
 */
export function mergeIntoSingleFile(files: readonly ExportFile[]): string {
  const imports = new Set<string>();
  const bodies: string[] = [];
  const order = (path: string) =>
    path.endsWith("app_tokens.dart") ? 0 : path.endsWith("app_theme.dart") ? 1 : path.endsWith("app_actions.dart") ? 2 : path.includes("/widgets/") ? 3 : path.includes("/screens/") ? 4 : path.endsWith("app_router.dart") ? 5 : 6;
  const sources = files.filter((f) => f.path.startsWith("lib/") && f.path !== "lib/main.dart" && f.path.endsWith(".dart")).sort((a, b) => order(a.path) - order(b.path) || a.path.localeCompare(b.path));

  sources.forEach((file, index) => {
    const kept: string[] = [];
    for (const line of file.content.split("\n")) {
      const match = IMPORT_LINE.exec(line);
      if (!match) kept.push(line);
      else if (match[1].startsWith("package:") || match[1].startsWith("dart:")) imports.add(match[1]);
    }
    bodies.push(kept.join("\n").replace(/\b_rows(\d+)\b/g, `_rows${index}_$1`).trim());
  });

  const header = [...imports].sort((a, b) => (a.startsWith("dart:") === b.startsWith("dart:") ? a.localeCompare(b) : a.startsWith("dart:") ? -1 : 1)).map((i) => `import '${i}';`);
  return [...header, "", ...bodies.flatMap((b) => [b, ""]), "void main() => runApp(const App());", ""].join("\n");
}

/** The whole project as one runnable file. `assetData` (asset id → base64) embeds the images that fit the limit. */
export function buildPreviewSource(doc: ProjectDocument, assetData: Readonly<Record<string, string>> = {}): { source: string; skippedAssets: string[] } {
  const usable: Record<string, string> = {};
  const skippedAssets: string[] = [];
  for (const asset of doc.assets) {
    const data = assetData[asset.id];
    // base64 is 4/3 of the byte size.
    if (data && (data.length * 3) / 4 <= PREVIEW_ASSET_BYTES_LIMIT) usable[asset.id] = data;
    else skippedAssets.push(asset.name);
  }
  // With no usable bytes, still ask for preview mode so `Image.asset` (which cannot load there) becomes a placeholder.
  const previewAssets = doc.assets.length > 0 && Object.keys(usable).length === 0 ? { __none__: "" } : usable;
  const { files } = generateDart(doc, { project: true, previewAssets });
  return { source: mergeIntoSingleFile(files), skippedAssets };
}
