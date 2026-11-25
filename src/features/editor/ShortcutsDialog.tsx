"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useEditorStore } from "./store";

const ROWS: [string, string][] = [
  ["Undo / Redo", "Ctrl/⌘+Z · Ctrl/⌘+Shift+Z (or Ctrl+Y)"],
  ["Delete selected widget", "Delete / Backspace"],
  ["Duplicate", "Ctrl/⌘+D"],
  ["Move up / down among siblings", "Alt+↑ / Alt+↓"],
  ["Move out of / into container", "Alt+← / Alt+→"],
  ["Select parent · Deselect", "Shift+Enter · Esc"],
  ["Zoom in / out / 100% / fit", "Ctrl/⌘+= · Ctrl/⌘+− · Ctrl/⌘+0 · Ctrl/⌘+1"],
  ["Pan canvas", "Space+drag · middle mouse"],
  ["Layers: navigate · expand/collapse · rename", "↑ ↓ · ← → · F2"],
  ["Show this help", "?"],
];

export function ShortcutsDialog() {
  const open = useEditorStore((s) => s.shortcutsOpen);
  const setOpen = useEditorStore((s) => s.setShortcutsOpen);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby="shortcuts-title" onClose={() => setOpen(false)} className="m-auto w-[min(520px,92vw)] rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-0 text-[var(--studio-text)] backdrop:bg-black/60">
      <div className="flex items-center justify-between border-b border-[var(--studio-border)] px-4 py-3">
        <h2 id="shortcuts-title" className="text-sm font-semibold">
          Keyboard shortcuts
        </h2>
        <button type="button" className="studio-btn studio-icon-btn" aria-label="Close shortcuts" onClick={() => setOpen(false)}>
          <X size={15} aria-hidden />
        </button>
      </div>
      <dl className="grid gap-x-4 gap-y-2 px-4 py-3 text-xs sm:grid-cols-[1fr_auto]">
        {ROWS.map(([label, keys]) => (
          <div key={label} className="contents">
            <dt className="text-[var(--studio-muted)]">{label}</dt>
            <dd className="font-mono">{keys}</dd>
          </div>
        ))}
      </dl>
      <p className="border-t border-[var(--studio-border)] px-4 py-2 text-[11px] text-[var(--studio-muted)]">Shortcuts are disabled while typing in a text field or the code editor.</p>
    </dialog>
  );
}
