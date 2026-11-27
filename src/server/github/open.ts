import { z } from "zod";
import type { GitHubClient } from "./client";
import { GitHubError } from "./client";

export const PROJECT_FILE = ".studio/project.json";
const MANIFEST_FILE = "flutter_ui_studio_manifest.json";
const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 24 * 1024 * 1024;
const MAX_IMAGES = 100;

export type OpenedProject = { document: string; assets: { id: string; mimeType: string; base64: string }[]; missing: string[] };

/** Only the studio's own image folder is read, whatever a manifest claims. */
const manifestSchema = z.object({ assets: z.array(z.object({ id: z.string().min(1), path: z.string().regex(/^assets\/images\/[^/\\]+$/), mimeType: z.string().min(1).max(100) })).max(MAX_IMAGES) });

/**
 * Reads a project pushed by the studio: `.studio/project.json` (the document, returned as text for the client to validate) and
 * the images the export manifest lists. `null` when the branch holds no studio project. Images that are gone are reported, not fatal.
 */
export async function readStudioProject(client: GitHubClient, repo: string, branch: string): Promise<OpenedProject | null> {
  const document = await client.readFile(repo, branch, PROJECT_FILE, MAX_DOCUMENT_BYTES);
  if (!document) return null;
  const assets: OpenedProject["assets"] = [];
  const missing: string[] = [];
  const manifestBytes = await client.readFile(repo, branch, MANIFEST_FILE, MAX_DOCUMENT_BYTES);
  let manifest: z.infer<typeof manifestSchema> | null = null;
  if (manifestBytes) {
    try {
      const parsed = manifestSchema.safeParse(JSON.parse(manifestBytes.toString("utf8")));
      manifest = parsed.success ? parsed.data : null;
    } catch {
      manifest = null;
    }
  }
  let total = 0;
  for (const entry of manifest?.assets ?? []) {
    try {
      const bytes = await client.readFile(repo, branch, entry.path, MAX_IMAGE_BYTES);
      if (!bytes) missing.push(entry.path);
      else if ((total += bytes.length) > MAX_TOTAL_IMAGE_BYTES) throw new GitHubError(413, "The project's images are larger than 24 MB");
      else assets.push({ id: entry.id, mimeType: entry.mimeType, base64: bytes.toString("base64") });
    } catch (error) {
      if (error instanceof GitHubError && error.status === 413) throw error;
      missing.push(entry.path);
    }
  }
  return { document: document.toString("utf8"), assets, missing };
}
