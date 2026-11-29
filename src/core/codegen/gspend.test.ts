import { describe, expect, it } from "vitest";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createStarterProject } from "@/core/document/factory";
import { parseProject } from "@/core/document/validate";
import { parseProjectFile } from "@/core/persistence/project-file";
import { buildPreviewSource } from "@/features/code/preview-source";
import { generateDart } from "./generate";

const project = () => {
  const doc = createStarterProject("G-Spend", "gspend");
  const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.value;
};
const build = () => generateDart(project(), { project: true });

describe("G-Spend starter (full tool stress test)", () => {
  const result = build();
  const files = Object.fromEntries(result.files.map((f) => [f.path, f.content]));
  const all = Object.values(files).join("\n");

  it("writes an importable project file when GSPEND_PROJECT_FILE is set", () => {
    const out = process.env.GSPEND_PROJECT_FILE;
    if (!out) return;
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(project(), null, 2)}\n`);
    expect(parseProjectFile(readFileSync(out, "utf8")).ok).toBe(true);
  });

  it("writes the DartPad preview project when GSPEND_PREVIEW_DIR is set", () => {
    const out = process.env.GSPEND_PREVIEW_DIR;
    if (!out) return;
    const { files: previewFiles } = buildPreviewSource(project());
    for (const file of previewFiles) {
      const target = join(out, file.path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, file.content);
    }
  });

  it("dumps the full project when GSPEND_DIR is set", () => {
    const out = process.env.GSPEND_DIR;
    if (!out) return;
    for (const file of result.files) {
      const target = join(out, file.path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, file.content);
    }
  });

  it("has no codegen errors", () => {
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("exports five screens with navigation between them", () => {
    for (const name of ["home", "add_expense", "transactions", "budgets", "settings"]) {
      expect(files[`lib/features/${name}/presentation/${name}_screen.dart`]).toBeDefined();
    }
    expect(all).toContain("context.push(");
    expect(files["lib/core/router/app_router.dart"]).toContain("/add_expense");
  });

  it("exports the CRUD functions with persistence", () => {
    expect(all).toContain("void loadExpenses(WidgetRef ref)");
    expect(all).toContain("void addExpense(WidgetRef ref, String amount, String categoryName, String note)");
    expect(all).toContain("void clearAll(WidgetRef ref)");
    expect(all).toContain("void saveBudget(WidgetRef ref, String amountText)");
    expect(all).toContain("jsonEncode(list)");
    expect(all).toContain("ref.read(totalProvider.notifier).set(");
  });

  it("exports the chart custom widget and the transactions list", () => {
    expect(all).toContain("SpendChart(");
    expect(all).toContain("Colors.blue");
    expect(all).toContain("ListView.separated(");
    expect(all).toContain("rows1[index]['title']");
  });

  it("keeps state, persistence, rules and the production extras", () => {
    expect(all).toContain("Persistence.write(");
    expect(files["lib/l10n/app_en.arb"]).toBeDefined();
    expect(files["lib/flavors.dart"]).toBeDefined();
    expect(files["lib/shared/error_boundary.dart"]).toBeDefined();
    expect(files["test/screens_test.dart"]).toContain("renders without throwing");
    expect(files["lib/features/home/presentation/home_screen.dart"]).toContain("loadExpenses(ref)");
  });
});
