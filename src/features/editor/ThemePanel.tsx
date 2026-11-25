"use client";

import { Plus, Trash2 } from "lucide-react";
import {
  DEFAULT_APP_THEME,
  addColorToken,
  addTextStyleToken,
  deleteColorToken,
  deleteTextStyleToken,
  setAppTheme,
  updateColorToken,
  updateTextStyleToken,
} from "@/core/commands";
import { hexOpacity, hexWithOpacity } from "@/core/document";
import { OpacityControl } from "@/features/inspector/controls";
import { selectDoc, useEditorStore } from "./store";
import { PanelHeader } from "@/shared/ui";
import { SimpleSelect } from "@/components/ui/select";
import { useState } from "react";

const MODES = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

/** App-level Material theme: exported as `ColorScheme.fromSeed(...)` + `ThemeData` in `lib/theme/app_theme.dart`. */
function AppThemeSection() {
  const app = useEditorStore(selectDoc).theme.app;
  const run = useEditorStore((s) => s.run);
  const [fontDraft, setFontDraft] = useState<string | null>(null);

  if (!app) {
    return (
      <section aria-label="App theme" className="mb-5">
        <h3 className="studio-section-title mb-1">App theme</h3>
        <p className="mb-2 text-xs text-[var(--studio-muted)]">
          Generate a Material <code>ThemeData</code> for the whole app from one seed color (light and dark).
        </p>
        <button type="button" className="studio-btn studio-btn-border" onClick={() => run((d) => setAppTheme(d, DEFAULT_APP_THEME))}>
          <Plus size={13} aria-hidden /> Add app theme
        </button>
      </section>
    );
  }

  return (
    <section aria-label="App theme" className="mb-5">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="studio-section-title">App theme</h3>
        <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label="Remove app theme" title="Remove app theme" onClick={() => run((d) => setAppTheme(d, null))}>
          <Trash2 size={12} aria-hidden />
        </button>
      </div>
      <div className="grid grid-cols-[88px_1fr] items-center gap-x-2 gap-y-2 text-xs">
        <label htmlFor="app-seed" className="text-[var(--studio-muted)]">Seed color</label>
        <div className="flex items-center gap-1.5">
          <input
            id="app-seed"
            type="color"
            aria-label="Seed color"
            className="h-7 w-8 shrink-0 rounded border border-[var(--studio-border)] bg-transparent p-0.5"
            value={`#${app.seedColor.slice(-6)}`}
            onChange={(e) => run((d) => setAppTheme(d, { seedColor: e.target.value }))}
          />
          <code className="text-[11px] text-[var(--studio-muted)]">{app.seedColor}</code>
        </div>
        <label htmlFor="app-mode" className="text-[var(--studio-muted)]">Theme mode</label>
        <SimpleSelect id="app-mode" label="Theme mode" value={app.themeMode} options={MODES.map((m) => ({ value: m.value, label: m.label }))} onValueChange={(v) => run((d) => setAppTheme(d, { themeMode: v as typeof app.themeMode }))} />
        <label htmlFor="app-m3" className="text-[var(--studio-muted)]">Material 3</label>
        <input id="app-m3" type="checkbox" className="h-4 w-4" checked={app.useMaterial3} onChange={(e) => run((d) => setAppTheme(d, { useMaterial3: e.target.checked }))} />
        <label htmlFor="app-font" className="text-[var(--studio-muted)]">Font family</label>
        <input
          id="app-font"
          className="studio-input"
          placeholder="Default (Roboto)"
          value={fontDraft ?? app.fontFamily ?? ""}
          onChange={(e) => setFontDraft(e.target.value)}
          onBlur={() => {
            if (fontDraft !== null) run((d) => setAppTheme(d, { fontFamily: fontDraft }));
            setFontDraft(null);
          }}
        />
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-[var(--studio-muted)]">
        Applies to the exported app only: the canvas keeps a fixed Material look. Add the font to your Flutter project yourself.
      </p>
    </section>
  );
}

export function ThemePanel() {
  const theme = useEditorStore(selectDoc).theme;
  const run = useEditorStore((s) => s.run);

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Theme" />
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <AppThemeSection />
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
              <li key={t.id} className="grid gap-1">
                <div className="flex items-center gap-1.5">
                <input type="color" aria-label={`${t.name} color`} className="h-7 w-8 shrink-0 rounded border border-[var(--studio-border)] bg-transparent p-0.5" value={`#${t.value.slice(-6)}`} onChange={(e) => run((d) => updateColorToken(d, t.id, { value: hexWithOpacity(e.target.value, hexOpacity(t.value)) }))} />
                <input className="studio-input flex-1" aria-label={`Name of color token ${t.name}`} value={t.name} onChange={(e) => run((d) => updateColorToken(d, t.id, { name: e.target.value }))} />
                <code className="w-[72px] shrink-0 truncate text-[11px] text-[var(--studio-muted)]">{t.value}</code>
                <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={`Delete color token ${t.name}`} onClick={() => run((d) => deleteColorToken(d, t.id))}>
                  <Trash2 size={12} aria-hidden />
                </button>
                </div>
                <OpacityControl label={`${t.name} color`} hex={t.value} onChange={(value) => run((d) => updateColorToken(d, t.id, { value }))} />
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
                    <SimpleSelect
                      label={`${t.name} font weight`}
                      value={String(t.style.fontWeight ?? 400)}
                      options={[100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => ({ value: String(w), label: String(w) }))}
                      onValueChange={(v) => run((d) => updateTextStyleToken(d, t.id, { style: { ...t.style, fontWeight: Number(v) as 400 } }))}
                    />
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
