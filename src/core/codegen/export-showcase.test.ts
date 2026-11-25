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
