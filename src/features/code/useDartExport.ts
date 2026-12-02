import { useMemo } from "react";
import { generateDart, type GenerateResult } from "@/core/codegen";
import type { Diagnostic } from "@/core/diagnostics";
import type { ProjectDocument } from "@/core/document";
import { validateLayout } from "@/core/layout";

export type DartExport = GenerateResult & { allDiagnostics: Diagnostic[] };

const severityRank = { error: 0, warning: 1, info: 2 } as const;

export function buildDartExport(doc: ProjectDocument): DartExport {
  const result = generateDart(doc, { project: true });
  const overrides = doc.codeOverrides ?? {};
  const files = result.files.map((f) => (overrides[f.path] !== undefined ? { ...f, content: overrides[f.path] } : f));
  const allDiagnostics = [...validateLayout(doc), ...result.diagnostics].sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
  return { ...result, files, allDiagnostics };
}

/** Memoized per document identity; callers only mount this while the code panel is open. */
export function useDartExport(doc: ProjectDocument): DartExport {
  return useMemo(() => buildDartExport(doc), [doc]);
}
