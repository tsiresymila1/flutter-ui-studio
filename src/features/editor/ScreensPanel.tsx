"use client";

import { Copy, Plus, Smartphone, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { guardsOf, listFlows, variablesOf } from "@/core/document";
import { addScreen, deleteScreen, duplicateScreen, renameScreen, setScreenRoute } from "@/core/commands";
import { runInline } from "./actions";
import { selectDoc, useEditorStore } from "./store";
import { PanelHeader, SegmentedTabs } from "@/shared/ui";
import { GuardsSection, RoutingSection } from "./RoutingPanel";
import { screenPaths } from "./screen-paths";

type ScreensTab = "screens" | "routing" | "guards";

/** Screens tab: three sub-tabs, Screens (the list), Routing (404, error, routes table) and Guards. */
export function ScreensPanel() {
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const [tab, setTab] = useState<ScreensTab>("screens");
  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Screens">
        {tab === "screens" && (
          <button type="button" className="studio-btn studio-btn-border" onClick={() => run((d) => addScreen(d))}>
            <Plus size={13} aria-hidden /> New
          </button>
        )}
      </PanelHeader>
      <SegmentedTabs
        label="Screens sections"
        idPrefix="screens"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "screens", label: "Screens", count: doc.screens.length },
          { id: "routing", label: "Routing" },
          { id: "guards", label: "Guards", count: guardsOf(doc).length },
        ]}
      />
      <div id="screens-panel" role="tabpanel" aria-labelledby={`screens-tab-${tab}`} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-3">
        {tab === "screens" && <ScreensList />}
        {tab === "routing" && <RoutingSection />}
        {tab === "guards" && <GuardsSection />}
      </div>
    </div>
  );
}

function ScreensList() {
  const doc = useEditorStore(selectDoc);
  const activeId = useEditorStore((s) => s.activeScreenId);
  const setActive = useEditorStore((s) => s.setActiveScreen);
  const run = useEditorStore((s) => s.run);
  const [renaming, setRenaming] = useState<string | null>(null);
  const paths = screenPaths(doc);
  const flows = useMemo(() => listFlows(doc), [doc]);
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  return (
    <ul className="grid gap-1.5" aria-label="Screens">
      {doc.screens.map((s) => {
        const active = s.id === activeId;
        const entry = paths.get(s.id);
        const flowCount = flows.filter((f) => f.group.type === "screen" && f.group.screenId === s.id).length;
        const variableCount = variablesOf(doc).filter((v) => v.scope.type === "screen" && v.scope.screenId === s.id).length;
        return (
          <li key={s.id} className="group">
            <div className="rounded-md border px-2 py-1.5" style={{ borderColor: active ? "var(--studio-accent)" : "var(--studio-border)", background: active ? "var(--studio-accent-soft)" : "var(--studio-bg)" }}>
              <div className="flex items-center gap-2">
                <Smartphone size={14} className="shrink-0" style={{ color: active ? "var(--studio-accent)" : "var(--studio-muted)" }} aria-hidden />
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
                  <button type="button" className="min-w-0 flex-1 truncate text-left text-xs font-medium" aria-current={active ? "true" : undefined} onClick={() => setActive(s.id)} onDoubleClick={() => setRenaming(s.id)} title="Click to open, double-click to rename">
                    {s.name}
                  </button>
                )}
                <span className={`flex shrink-0 focus-within:opacity-100 group-hover:opacity-100 ${active ? "" : "opacity-0"}`}>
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
              <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 pl-[22px] text-[11px] text-[var(--studio-muted)]">
                <code className="truncate">{entry?.path}</code>
                <span aria-hidden>·</span>
                <span>
                  {s.width}×{s.height}
                </span>
                {(flowCount > 0 || variableCount > 0) && (
                  <>
                    <span aria-hidden>·</span>
                    <span>{[flowCount > 0 ? plural(flowCount, "flow") : "", variableCount > 0 ? plural(variableCount, "variable") : ""].filter(Boolean).join(", ")}</span>
                  </>
                )}
              </p>
              {active && (
                <div className="mt-1.5 grid grid-cols-[40px_minmax(0,1fr)] items-center gap-x-2 pl-[22px]">
                  <label htmlFor={`route-${s.id}`} className="text-[11px] text-[var(--studio-muted)]">
                    Route
                  </label>
                  <RouteInput id={`route-${s.id}`} value={s.route ?? ""} placeholder={`auto${doc.screens[0].id === s.id ? " (/)" : ""}`} onCommit={(v) => runInline((d) => setScreenRoute(d, s.id, v))} />
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function RouteInput({ id, value, placeholder, onCommit }: { id: string; value: string; placeholder: string; onCommit: (value: string) => string | null }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <input
        id={id}
        className="studio-input h-6 font-mono"
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        value={draft ?? value}
        onChange={(e) => {
          setDraft(e.target.value);
          setError(onCommit(e.target.value));
        }}
        onBlur={() => {
          setDraft(null);
          setError(null);
        }}
      />
      {error && (
        <p role="alert" className="mt-0.5 text-[11px] text-[var(--studio-danger)]">
          {error}
        </p>
      )}
    </div>
  );
}
