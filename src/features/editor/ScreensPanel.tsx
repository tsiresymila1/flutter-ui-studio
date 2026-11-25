"use client";

import { Copy, Plus, Smartphone, Trash2 } from "lucide-react";
import { useState } from "react";
import { addScreen, deleteScreen, duplicateScreen, renameScreen } from "@/core/commands";
import { selectDoc, useEditorStore } from "./store";
import { PanelHeader } from "@/shared/ui";

export function ScreensPanel() {
  const doc = useEditorStore(selectDoc);
  const activeId = useEditorStore((s) => s.activeScreenId);
  const setActive = useEditorStore((s) => s.setActiveScreen);
  const run = useEditorStore((s) => s.run);
  const [renaming, setRenaming] = useState<string | null>(null);

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Screens">
        <button type="button" className="studio-btn studio-btn-border" onClick={() => run((d) => addScreen(d))}>
          <Plus size={13} aria-hidden /> New
        </button>
      </PanelHeader>
      <ul className="min-h-0 flex-1 overflow-y-auto p-2" aria-label="Screens">
        {doc.screens.map((s) => {
          const active = s.id === activeId;
          return (
            <li key={s.id} className="group mb-1">
              <div
                className="flex items-center gap-2 rounded-md border px-2 py-1.5"
                style={{ borderColor: active ? "var(--studio-accent)" : "var(--studio-border)", background: active ? "var(--studio-accent-soft)" : undefined }}
              >
                <Smartphone size={14} className="shrink-0 text-[var(--studio-muted)]" aria-hidden />
                {renaming === s.id ? (
                  <input
                    autoFocus
                    className="studio-input h-6 flex-1"
                    aria-label={`Rename screen ${s.name}`}
                    defaultValue={s.name}
                    onBlur={(e) => {
                      run((d) => renameScreen(d, s.id, e.target.value));
                      setRenaming(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      if (e.key === "Escape") setRenaming(null);
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate text-left text-xs font-medium"
                    aria-current={active ? "true" : undefined}
                    onClick={() => setActive(s.id)}
                    onDoubleClick={() => setRenaming(s.id)}
                    title="Click to open, double-click to rename"
                  >
                    {s.name}
                    <span className="ml-2 font-normal text-[var(--studio-muted)]">
                      {s.width}×{s.height}
                    </span>
                  </button>
                )}
                <span className="flex opacity-0 focus-within:opacity-100 group-hover:opacity-100">
                  <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={`Duplicate screen ${s.name}`} title="Duplicate" onClick={() => run((d) => duplicateScreen(d, s.id))}>
                    <Copy size={12} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="studio-btn studio-icon-btn h-6 w-6"
                    aria-label={`Delete screen ${s.name}`}
                    title={doc.screens.length === 1 ? "A project needs at least one screen" : "Delete"}
                    disabled={doc.screens.length === 1}
                    onClick={() => run((d) => deleteScreen(d, s.id))}
                  >
                    <Trash2 size={12} aria-hidden />
                  </button>
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
