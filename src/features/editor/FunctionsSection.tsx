"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { addFunction, deleteFunction, renameFunction } from "@/core/commands";
import { callCounts, functionHomes, functionsOf, type FunctionDefinition } from "@/core/document";
import { FunctionEditorDialog } from "@/features/functions/FunctionEditorDialog";
import { selectDoc, useEditorStore } from "./store";

function NameInput({ fn, onCommit }: { fn: FunctionDefinition; onCommit: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const finish = () => {
    if (draft !== null && draft !== fn.name) onCommit(draft);
    setDraft(null);
  };
  return (
    <input
      className="studio-input min-w-0 flex-1 font-mono"
      aria-label={`Name of function ${fn.name}`}
      value={draft ?? fn.name}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}

/** Functions that actions call: write their Dart bodies here (exported per feature). */
export function FunctionsSection() {
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const [editing, setEditing] = useState<string | null>(null);
  const defs = functionsOf(doc);
  const counts = callCounts(doc);
  const homes = functionHomes(doc);
  const stubs = [...counts.keys()].filter((n) => !defs.some((f) => f.name === n)).sort();
  const where = (name: string) => {
    const home = homes.get(name);
    if (!home) return "Not called: exported to shared";
    if (home.type === "shared") return "Exported to shared";
    return `Exported to screen ${doc.screens.find((s) => s.id === home.screenId)?.name ?? ""}`;
  };
  const nextName = () => {
    const taken = new Set([...defs.map((f) => f.name), ...counts.keys()]);
    for (let i = 1; ; i += 1) if (!taken.has(`function${i}`)) return `function${i}`;
  };

  return (
    <section aria-label="Functions" className="mt-5">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="studio-section-title">Functions</h3>
        <button type="button" className="studio-btn studio-btn-border" aria-label="Add function" onClick={() => {
            const name = nextName();
            if (run((d) => addFunction(d, { name })).ok) setEditing(name);
          }}>
          <Plus size={13} aria-hidden /> Add
        </button>
      </div>
      {defs.length === 0 && stubs.length === 0 && (
        <p className="text-xs leading-relaxed text-[var(--studio-muted)]">
          A <b>Call function</b> action runs a function. Write its Dart body here (or from the action) and it is exported into the screen&apos;s <code>application/</code> folder, with <code>ref</code> to read and write state.
        </p>
      )}
      <ul className="grid gap-2">
        {defs.map((f) => (
          <li key={f.id} aria-label={`Function ${f.name}`} className="grid gap-1.5 rounded border border-[var(--studio-border)] p-2">
            <div className="flex items-center gap-1.5">
              <NameInput fn={f} onCommit={(name) => void run((d) => renameFunction(d, f.id, name))} />
              <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0" aria-label={`Delete function ${f.name}`} onClick={() => void run((d) => deleteFunction(d, f.id))}>
                <Trash2 size={12} aria-hidden />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-[var(--studio-muted)]">
                {where(f.name)} · {counts.get(f.name) ?? 0} call{(counts.get(f.name) ?? 0) === 1 ? "" : "s"}
              </p>
              <button type="button" className="studio-btn studio-btn-border" aria-label={`Edit body of ${f.name}`} onClick={() => setEditing(f.name)}>
                Edit body
              </button>
            </div>
          </li>
        ))}
        {stubs.map((name) => (
          <li key={name} aria-label={`Function ${name} without body`} className="flex items-center justify-between gap-2 rounded border border-dashed border-[var(--studio-border)] p-2">
            <div className="min-w-0">
              <code className="block truncate text-xs">{name}</code>
              <p className="text-[11px] text-[var(--studio-muted)]">No body: exports a TODO stub · {counts.get(name)} call{counts.get(name) === 1 ? "" : "s"}</p>
            </div>
            <button type="button" className="studio-btn studio-btn-border shrink-0" aria-label={`Write body of ${name}`} onClick={() => {
                if (run((d) => addFunction(d, { name })).ok) setEditing(name);
              }}>
              Write body
            </button>
          </li>
        ))}
      </ul>
      {editing && <FunctionEditorDialog name={editing} open onClose={() => setEditing(null)} />}
    </section>
  );
}
