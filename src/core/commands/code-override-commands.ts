import { produce } from "immer";
import type { ProjectDocument } from "@/core/document/types";
import { succeed, type CommandResult } from "./result";

/** Saves a hand-edited override of one generated Dart file (or clears it with `null`). */
export function setCodeOverride(doc: ProjectDocument, path: string, content: string | null): CommandResult {
  const next = produce(doc, (d) => {
    const overrides = { ...(d.codeOverrides ?? {}) };
    if (content === null) delete overrides[path];
    else overrides[path] = content;
    d.codeOverrides = Object.keys(overrides).length > 0 ? overrides : undefined;
  });
  return succeed(next, { label: content === null ? `Reset ${path}` : `Edit ${path}` });
}
