import { produce } from "immer";
import type { ProjectDocument } from "@/core/document/types";
import { succeed, type CommandResult } from "./result";

export function setL10n(doc: ProjectDocument, l10n: ProjectDocument["l10n"]): CommandResult {
  const next = produce(doc, (d) => { d.l10n = l10n; });
  return succeed(next, { label: "Update localization" });
}
