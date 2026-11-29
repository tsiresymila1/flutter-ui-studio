import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createStarterProject } from "@/core/document/factory";
import { parseProject } from "@/core/document/validate";
import { parseProjectFile } from "@/core/persistence/project-file";
import { generateDart } from "./generate";
import { buildPreviewSource } from "@/features/code/preview-source";

const project = () => {
  const doc = createStarterProject("G-Spend", "gspend");
  const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.value;
};
const build = () => generateDart(project(), { project: true });

describe("G-Spend starter (tool stress test)", () => {
  it("writes the DartPad preview project when GSPEND_PREVIEW_DIR is set", () => {
    const out = process.env.GSPEND_PREVIEW_DIR;
    if (!out) return;
    const { files } = buildPreviewSource(project());
    for (const file of files) {
      const target = join(out, file.path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, file.content);
    }
  });

  it("writes an importable project file when GSPEND_PROJECT_FILE is set", () => {
    const out = process.env.GSPEND_PROJECT_FILE;
    if (!out) return;
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(project(), null, 2)}\n`);
    expect(parseProjectFile(readFileSync(out, "utf8")).ok).toBe(true);
  });

  it("dumps the full project when GSPEND_DIR is set", () => {
    const out = process.env.GSPEND_DIR;
    if (!out) return;
    for (const file of build().files) {
      const target = join(out, file.path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, file.content);
    }
  });

  const result = build();
  const files = Object.fromEntries(result.files.map((f) => [f.path, f.content]));
  const all = Object.values(files).join("\n");

  it("has no codegen errors", () => {
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("exports a pure-Flutter chart that also works in the preview", () => {
    expect(all).not.toContain("fl_chart");
    expect(all).toContain("SpendChart(");
    expect(all).toContain("Colors.blue");
    expect(all).toContain("crossAxisAlignment: CrossAxisAlignment.end");
  });

  it("exports the mocked API, response binding and async flow", () => {
    expect(files["pubspec.yaml"]).toContain("http:");
    expect(files["lib/api.dart"]).toContain("http.get(");
    const preview = Object.fromEntries(generateDart(project(), { project: true, previewMocks: true }).files.map((f) => [f.path, f.content]));
    expect(preview["lib/api.dart"]).toContain("http.Response('{\"items\"");
    expect(all).toContain("jsonAt(");
    expect(all).toContain("ref.read(noteProvider.notifier).set('loading')");
  });

  it("exports two screens with navigation and state", () => {
    expect(files["lib/features/home/presentation/home_screen.dart"]).toBeDefined();
    expect(files["lib/features/add_expense/presentation/add_expense_screen.dart"]).toBeDefined();
    expect(all).toContain("context.push(");
    expect(all).toContain("ref.read(totalProvider.notifier).set(25.0)");
  });

  it("ships the production extras", () => {
    expect(files["lib/l10n/app_en.arb"]).toBeDefined();
    expect(files["lib/flavors.dart"]).toBeDefined();
    expect(files["lib/shared/error_boundary.dart"]).toBeDefined();
    expect(files["test/screens_test.dart"]).toContain("renders without throwing");
  });
});
