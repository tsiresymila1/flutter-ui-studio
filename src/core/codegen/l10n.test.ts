import { describe, expect, it } from "vitest";
import { createStarterProject } from "@/core/document/factory";
import { parseProject } from "@/core/document/validate";
import { generateDart } from "./generate";

describe("localization exports", () => {
  it("emits an ARB file per configured locale", () => {
    const doc = createStarterProject("L10n", "blank");
    doc.l10n = { locales: ["en", "fr"], entries: [{ key: "welcome", values: { en: "Welcome", fr: "Bienvenue" } }] };
    const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
    const result = generateDart(parsed.ok ? parsed.value : doc, { project: true });
    const files = Object.fromEntries(result.files.map((f) => [f.path, f.content]));
    expect(files["lib/l10n/app_en.arb"]).toBeDefined();
    expect(files["lib/l10n/app_fr.arb"]).toContain("Bienvenue");
  });
});
