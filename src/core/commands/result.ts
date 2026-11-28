import type { FlowUsage, ProjectDocument } from "@/core/document";

export type CommandErrorCode =
  | "not-found"
  | "invalid-placement"
  | "invalid-props"
  | "invalid-reference"
  | "root-protected"
  | "cycle"
  | "duplicate-id"
  | "last-screen"
  | "in-use"
  | "exposed-prop";

export type CommandError = { code: CommandErrorCode; message: string; /** Where the blocks that still use the deleted thing live. */ usages?: FlowUsage[] };

export type CommandMeta = {
  /** Human label for undo/redo tooltips. */
  label: string;
  /** Node to select afterwards (`null` clears selection). Omitted = keep selection. */
  selectNodeId?: string | null;
  /** Screen to activate afterwards. */
  activeScreenId?: string;
  /** Consecutive commands with the same key may be merged into one undo step. */
  coalesceKey?: string;
};

export type CommandResult =
  | { ok: true; doc: ProjectDocument; meta: CommandMeta }
  | { ok: false; error: CommandError };

/** A command is a pure function of the document. */
export type Command = (doc: ProjectDocument) => CommandResult;

export const fail = (code: CommandErrorCode, message: string, extra?: Partial<CommandError>): CommandResult => ({
  ok: false,
  error: { code, message, ...extra },
});

export const succeed = (doc: ProjectDocument, meta: CommandMeta): CommandResult => ({ ok: true, doc, meta });
