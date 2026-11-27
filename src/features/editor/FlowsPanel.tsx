"use client";

import { GitBranch, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { SimpleSelect } from "@/components/ui/select";
import { filterFlows, listFlows, type FlowEntry, type FlowFilter } from "@/core/document";
import { FunctionEditorDialog } from "@/features/functions/FunctionEditorDialog";
import { EmptyState, PanelHeader } from "@/shared/ui";
import { selectDoc, useEditorStore } from "./store";

/**
 * Flows tab: every flow and function of the project, grouped by screen and a Global group. The list is derived from
 * the document (`listFlows`); only the filter lives here. A row selects the widget, opens its flow editor or the function.
 */
export function FlowsPanel() {
  const doc = useEditorStore(selectDoc);
  const [scope, setScope] = useState("all");
  const [query, setQuery] = useState("");
  const [editingFunction, setEditingFunction] = useState<string | null>(null);
  const all = useMemo(() => listFlows(doc), [doc]);
  const filter: FlowFilter = { scope: scope === "all" || scope === "global" ? scope : { screenId: scope.replace(/^screen:/, "") }, query };
  const shown = filterFlows(all, filter);

  const groups: { key: string; title: string; entries: FlowEntry[] }[] = [
    ...doc.screens.map((s) => ({ key: `screen:${s.id}`, title: s.name, entries: shown.filter((e) => e.group.type === "screen" && e.group.screenId === s.id) })),
    { key: "global", title: "Global", entries: shown.filter((e) => e.group.type === "global") },
  ].filter((g) => g.entries.length > 0);

  const open = (entry: FlowEntry) => {
    const store = useEditorStore.getState();
    const t = entry.target;
    if (t.type === "function") return setEditingFunction(t.name);
    if (t.type === "widget") {
      store.setActiveScreen(t.screenId);
      store.select(t.nodeId);
      store.requestFlow({ nodeId: t.nodeId, screenId: null, path: t.path });
    } else if (t.type === "componentWidget") {
      store.setActiveComponent(t.componentId);
      store.select(t.nodeId);
      store.requestFlow({ nodeId: t.nodeId, screenId: null, path: t.path });
    } else {
      store.setActiveScreen(t.screenId);
      if (entry.kind === "screenEvent") store.requestFlow({ nodeId: null, screenId: t.screenId, path: t.part });
    }
  };

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Flows" />
      <div className="grid gap-2 p-2">
        <SimpleSelect
          label="Show flows of"
          value={scope}
          options={[{ value: "all", label: "All flows" }, ...doc.screens.map((s) => ({ value: `screen:${s.id}`, label: `Screen: ${s.name}` })), { value: "global", label: "Global" }]}
          onValueChange={setScope}
        />
        <label className="relative block">
          <span className="sr-only">Search flows</span>
          <Search size={13} className="pointer-events-none absolute left-2 top-2 text-[var(--studio-muted)]" aria-hidden />
          <input type="search" className="studio-input pl-7" placeholder="Search flows" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 pb-3">
        {groups.length === 0 ? (
          <EmptyState icon={GitBranch} title={all.length === 0 ? "No flows yet" : "No flow matches"}>
            {all.length === 0 ? "Give a button an action flow, add a screen event (On load, On refresh…) in the screen inspector, or write a function in Logic." : "Try another search, or show all flows."}
          </EmptyState>
        ) : (
          groups.map((g) => (
            <section key={g.key} aria-label={g.title} className="mb-3">
              <h3 className="studio-section-title mb-1">{g.title}</h3>
              <ul className="grid gap-0.5">
                {g.entries.map((e) => (
                  <li key={e.id}>
                    <button type="button" className="flex w-full flex-col items-start rounded px-2 py-1 text-left hover:bg-[var(--studio-accent-soft)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--studio-accent)]" aria-label={`${e.title}, ${e.summary}`} onClick={() => open(e)}>
                      <span className="w-full truncate text-xs">{e.title}</span>
                      <span className="text-[11px] text-[var(--studio-muted)]">{e.summary}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
      {editingFunction !== null && <FunctionEditorDialog name={editingFunction} open onClose={() => setEditingFunction(null)} />}
    </div>
  );
}
