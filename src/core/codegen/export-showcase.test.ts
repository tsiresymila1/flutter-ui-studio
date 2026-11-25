import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { it } from "vitest";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { generateDart } from "./generate";

it("writes the showcase export to $DUMP_DIR (used by scripts/flutter-check.sh; no-op otherwise)", () => {
  const out = process.env.DUMP_DIR;
  if (!out) return;
  for (const f of generateDart(createShowcaseProject(), { project: true }).files) {
    const p = join(out, f.path);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, f.content);
  }
});

it("writes the single-file preview source to $PREVIEW_FILE (used to compile-check it with Flutter; no-op otherwise)", async () => {
  const out = process.env.PREVIEW_FILE;
  if (!out) return;
  const { buildPreviewSource } = await import("@/features/code/preview-source");
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  writeFileSync(out, buildPreviewSource(createShowcaseProject(), { asset_logo: png }).source);
});
