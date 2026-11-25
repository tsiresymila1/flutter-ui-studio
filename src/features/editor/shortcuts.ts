export type ShortcutAction =
  | "undo"
  | "redo"
  | "delete"
  | "duplicate"
  | "moveUp"
  | "moveDown"
  | "outdent"
  | "indent"
  | "deselect"
  | "selectParent"
  | "zoomIn"
  | "zoomOut"
  | "zoomReset"
  | "zoomFit"
  | "help";

export type KeyInfo = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented?: boolean;
  target: EventTargetLike | null;
};

/** The subset of `Element` the router needs, so it is testable without a DOM. */
export type EventTargetLike = {
  tagName?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
};

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** Typing targets own their keystrokes (including native undo): global shortcuts must not fire there. */
export function isEditableTarget(target: EventTargetLike | null): boolean {
  if (!target) return false;
  if (target.tagName && EDITABLE_TAGS.has(target.tagName.toUpperCase())) return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest?.(".monaco-editor, [contenteditable='true'], [role='textbox']"));
}

/** Maps a key event to an editor action, or `null` if it is not ours (or an editable control has focus). */
export function routeShortcut(e: KeyInfo): ShortcutAction | null {
  if (e.defaultPrevented || isEditableTarget(e.target)) return null;
  const mod = e.metaKey || e.ctrlKey;
  const key = e.key;
  const lower = key.length === 1 ? key.toLowerCase() : key;

  if (mod && !e.altKey) {
    if (lower === "z") return e.shiftKey ? "redo" : "undo";
    if (lower === "y") return "redo";
    if (lower === "d") return "duplicate";
    if (key === "=" || key === "+") return "zoomIn";
    if (key === "-" || key === "_") return "zoomOut";
    if (key === "0") return "zoomReset";
    if (key === "1") return "zoomFit";
    return null;
  }
  if (e.altKey && !mod) {
    if (key === "ArrowUp") return "moveUp";
    if (key === "ArrowDown") return "moveDown";
    if (key === "ArrowLeft") return "outdent";
    if (key === "ArrowRight") return "indent";
    return null;
  }
  if (key === "Delete" || key === "Backspace") return "delete";
  if (key === "Escape") return "deselect";
  if (key === "Enter" && e.shiftKey) return "selectParent";
  if (key === "?") return "help";
  return null;
}
