"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { setL10n } from "@/core/commands";
import { runInline } from "@/features/editor/actions";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { PanelHeader } from "@/shared/ui";

/** Editor for the ARB files generated alongside the project. */
export function LocalizationPanel() {
  const doc = useEditorStore(selectDoc);
  const l10n = doc.l10n ?? { locales: ["en"], entries: [] };
  const locales = l10n.locales.length ? l10n.locales : ["en"];
  const [draftKey, setDraftKey] = useState("");
  const [draftValues, setDraftValues] = useState<Record<string, string>>(Object.fromEntries(locales.map((l) => [l, ""])));

  const commit = (next: typeof l10n) => runInline((d) => setL10n(d, next));

  const addLocale = (code: string) => {
    const trimmed = code.trim().toLowerCase();
    if (!trimmed || locales.includes(trimmed)) return;
    commit({ locales: [...locales, trimmed], entries: l10n.entries.map((e) => ({ key: e.key, values: { ...e.values, [trimmed]: e.values.en ?? "" } })) });
  };

  const removeLocale = (code: string) => {
    if (code === "en" || locales.length <= 1) return;
    commit({ locales: locales.filter((l) => l !== code), entries: l10n.entries.map((e) => ({ key: e.key, values: Object.fromEntries(Object.entries(e.values).filter(([l]) => l !== code)) })) });
  };

  const addEntry = () => {
    const key = draftKey.trim();
    if (!key || l10n.entries.some((e) => e.key === key)) return;
    commit({ locales, entries: [...l10n.entries, { key, values: { ...draftValues } }] });
    setDraftKey("");
    setDraftValues(Object.fromEntries(locales.map((l) => [l, ""])));
  };

  const removeEntry = (key: string) => commit({ locales, entries: l10n.entries.filter((e) => e.key !== key) });

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Localization">
        <span className="text-[10px] text-[var(--studio-muted)]">{locales.length} locales · {l10n.entries.length} keys</span>
      </PanelHeader>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <section className="mb-4">
          <h3 className="mb-1 text-xs font-semibold">Locales</h3>
          <div className="flex flex-wrap gap-1.5">
            {locales.map((locale) => (
              <span key={locale} className="flex items-center gap-1 rounded-full border border-[var(--studio-border)] px-2 py-0.5 text-[11px]">
                {locale}
                {locale !== "en" && (
                  <button type="button" aria-label={`Remove ${locale}`} className="text-[var(--studio-muted)] hover:text-[var(--studio-text)]" onClick={() => removeLocale(locale)}>×</button>
                )}
              </span>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-1.5">
            <input className="studio-input h-7 flex-1 text-[11px]" placeholder="fr, es, de…" aria-label="New locale code" onKeyDown={(e) => { if (e.key === "Enter" && e.currentTarget.value.trim()) { addLocale(e.currentTarget.value); e.currentTarget.value = ""; } }} />
          </div>
        </section>

        <section className="mb-4">
          <h3 className="mb-1 text-xs font-semibold">Translated strings</h3>
          {l10n.entries.length === 0 && <p className="text-[11px] text-[var(--studio-muted)]">No keys yet. Add one below.</p>}
          <div className="grid gap-2">
            {l10n.entries.map((entry) => (
              <div key={entry.key} className="rounded-md border border-[var(--studio-border)] p-2">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <code className="text-[11px] font-semibold">{entry.key}</code>
                  <button type="button" aria-label={`Delete key ${entry.key}`} className="studio-btn studio-icon-btn h-5 w-5" onClick={() => removeEntry(entry.key)}><Trash2 size={11} aria-hidden /></button>
                </div>
                <div className="grid gap-1">
                  {locales.map((locale) => (
                    <label key={locale} className="grid grid-cols-[44px_1fr] items-center gap-1.5 text-[10px]">
                      <span className="text-[var(--studio-muted)]">{locale}</span>
                      <input
                        className="studio-input h-6 text-[11px]"
                        aria-label={`${entry.key} in ${locale}`}
                        value={entry.values[locale] ?? ""}
                        onChange={(e) => commit({ locales, entries: l10n.entries.map((it) => it.key === entry.key ? { ...it, values: { ...it.values, [locale]: e.target.value } } : it) })}
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-1 text-xs font-semibold">Add a key</h3>
          <div className="grid gap-1.5">
            <input className="studio-input h-7 text-[11px]" placeholder="welcomeTitle" aria-label="New key" value={draftKey} onChange={(e) => setDraftKey(e.target.value)} />
            {locales.map((locale) => (
              <input
                key={locale}
                className="studio-input h-7 text-[11px]"
                placeholder={`Value in ${locale}`}
                aria-label={`New value in ${locale}`}
                value={draftValues[locale] ?? ""}
                onChange={(e) => setDraftValues((prev) => ({ ...prev, [locale]: e.target.value }))}
              />
            ))}
            <button type="button" className="studio-btn studio-btn-primary h-7 justify-center text-[11px]" onClick={addEntry}>Add key</button>
          </div>
        </section>
      </div>
    </div>
  );
}
