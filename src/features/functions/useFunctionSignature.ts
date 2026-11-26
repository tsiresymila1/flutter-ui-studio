import { useMemo } from "react";
import { generateDart } from "@/core/codegen";
import type { ProjectDocument } from "@/core/document";

/**
 * The exact Dart signature a function will have (`void onLogin(WidgetRef ref, String value, …)`), taken from the export's manifest
 * so it always matches what the call sites pass. A function nobody calls takes just `WidgetRef ref`.
 */
export function useFunctionSignature(doc: ProjectDocument, name: string, enabled: boolean): string {
  return useMemo(() => {
    const fallback = `void ${name}(WidgetRef ref)`;
    if (!enabled) return fallback;
    try {
      const manifest = generateDart(doc).files.find((f) => f.path === "flutter_ui_studio_manifest.json")?.content;
      const actions = (JSON.parse(manifest ?? "{}") as { actions?: { name: string; signature: string }[] }).actions ?? [];
      return actions.find((a) => a.name === name)?.signature ?? fallback;
    } catch {
      return fallback;
    }
  }, [doc, name, enabled]);
}
