"use client";

import { Plus, Trash2 } from "lucide-react";
import {
  addColorToken,
  addTextStyleToken,
  deleteColorToken,
  deleteTextStyleToken,
  updateColorToken,
  updateTextStyleToken,
} from "@/core/commands";
import { selectDoc, useEditorStore } from "./store";
import { PanelHeader } from "@/shared/ui";

export function ThemePanel() {
  const theme = useEditorStore(selectDoc).theme;
  const run = useEditorStore((s) => s.run);

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Theme tokens" />
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <section aria-label="Color tokens" className="mb-5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="studio-section-title">Colors</h3>
            <button type="button" className="studio-btn studio-btn-border" onClick={() => run((d) => addColorToken(d, { name: `Color ${d.theme.colors.length + 1}`, value: "#6750A4" }))}>
              <Plus size={13} aria-hidden /> Add
            </button>
          </div>
          {theme.colors.length === 0 && <p className="text-xs text-[var(--studio-muted)]">No colors yet. Tokens let you restyle every widget that uses them at once.</p>}
          <ul className="grid gap-1.5">
            {theme.colors.map((t) => (
              <li key={t.id} className="flex items-center gap-1.5">
                <input type="color" aria-label={`${t.name} color`} className="h-7 w-8 shrink-0 rounded border border-[var(--studio-border)] bg-transparent p-0.5" value={`#${t.value.slice(-6)}`} onChange={(e) => run((d) => updateColorToken(d, t.id, { value: t.value.length === 9 ? `#${t.value.slice(1, 3)}${e.target.value.slice(1)}` : e.target.value }))} />
                <input className="studio-input flex-1" aria-label={`Name of color token ${t.name}`} value={t.name} onChange={(e) => run((d) => updateColorToken(d, t.id, { name: e.target.value }))} />
                <code className="w-[72px] shrink-0 truncate text-[11px] text-[var(--studio-muted)]">{t.value}</code>
                <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={`Delete color token ${t.name}`} onClick={() => run((d) => deleteColorToken(d, t.id))}>
                  <Trash2 size={12} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Text style tokens">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="studio-section-title">Text styles</h3>
            <button type="button" className="studio-btn studio-btn-border" onClick={() => run((d) => addTextStyleToken(d, { name: `Style ${d.theme.textStyles.length + 1}` }))}>
              <Plus size={13} aria-hidden /> Add
            </button>
          </div>
          {theme.textStyles.length === 0 && <p className="text-xs text-[var(--studio-muted)]">No text styles yet.</p>}
          <ul className="grid gap-2">
            {theme.textStyles.map((t) => (
              <li key={t.id} className="grid gap-1 rounded-md border border-[var(--studio-border)] p-2">
                <div className="flex items-center gap-1.5">
                  <input className="studio-input flex-1" aria-label={`Name of text style ${t.name}`} value={t.name} onChange={(e) => run((d) => updateTextStyleToken(d, t.id, { name: e.target.value }))} />
                  <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={`Delete text style ${t.name}`} onClick={() => run((d) => deleteTextStyleToken(d, t.id))}>
                    <Trash2 size={12} aria-hidden />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="grid gap-0.5 text-[10px] uppercase text-[var(--studio-muted)]">
                    Size
                    <input type="number" min={1} className="studio-input" aria-label={`${t.name} font size`} value={t.style.fontSize ?? ""} onChange={(e) => e.target.value !== "" && run((d) => updateTextStyleToken(d, t.id, { style: { ...t.style, fontSize: Number(e.target.value) } }))} />
                  </label>
                  <label className="grid gap-0.5 text-[10px] uppercase text-[var(--studio-muted)]">
                    Weight
                    <select className="studio-input" aria-label={`${t.name} font weight`} value={t.style.fontWeight ?? 400} onChange={(e) => run((d) => updateTextStyleToken(d, t.id, { style: { ...t.style, fontWeight: Number(e.target.value) as 400 } }))}>
                      {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
