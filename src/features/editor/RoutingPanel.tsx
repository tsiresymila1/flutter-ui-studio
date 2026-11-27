"use client";

import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { addGuard, deleteGuard, moveGuard, setRoutingScreen, updateGuard } from "@/core/commands";
import { GUARD_SCOPES, guardCovers, guardsOf, routeParams, variablesOf, type Guard, type GuardScopeMode, type ProjectDocument } from "@/core/document";
import { SimpleSelect } from "@/components/ui/select";
import { ConditionEditor, DraftInput, type OperandScope } from "@/features/flows/fields";
import { conditionSummary } from "@/features/inspector/condition-panel";
import { CountBadge, SectionEmpty } from "@/shared/ui";
import { screenPaths } from "./screen-paths";
import { selectDoc, useEditorStore } from "./store";

const SCOPE_LABEL: Record<GuardScopeMode, string> = { all: "Every screen", only: "Only these screens", except: "Every screen except these" };
const NONE = "__none__";

/** Screens that can be a redirect, 404 or error target: a screen that needs route parameters has nothing to fill them with. */
const plainScreens = (doc: ProjectDocument) => doc.screens.filter((s) => !s.route || routeParams(s.route).length === 0);

const label = "text-[10px] font-semibold uppercase tracking-wider text-[var(--studio-muted)]";

/** Routing tab: the 404 and error screens, and a read-only table of the routes with their guard status. */
export function RoutingSection() {
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const guards = guardsOf(doc);
  const paths = screenPaths(doc);
  const orNone = [{ value: NONE, label: "None (Flutter's default)" }, ...plainScreens(doc).map((s) => ({ value: s.id, label: s.name }))];
  return (
    <section aria-label="Routing" className="grid gap-3">
      <div className="studio-card grid gap-2">
        <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5 text-xs">
          <span className="text-[var(--studio-muted)]">404 screen</span>
          <SimpleSelect label="404 screen" value={doc.routing?.notFoundScreenId ?? NONE} options={orNone} onValueChange={(id) => run((d) => setRoutingScreen(d, "notFound", id === NONE ? undefined : id))} />
          <span className="text-[var(--studio-muted)]">Error screen</span>
          <SimpleSelect label="Error screen" value={doc.routing?.errorScreenId ?? NONE} options={orNone} onValueChange={(id) => run((d) => setRoutingScreen(d, "error", id === NONE ? undefined : id))} />
        </div>
        <p className="text-[11px] leading-snug text-[var(--studio-muted)]">The 404 screen shows for a path no screen has. The error screen replaces Flutter&rsquo;s red build-error widget in release builds.</p>
      </div>

      <div className="grid gap-1.5">
        <h3 className={label}>Routes</h3>
        <div className="overflow-hidden rounded-md border border-[var(--studio-border)]">
          <table className="w-full table-fixed border-collapse text-left text-[11px]" aria-label="Routes">
            <thead className="bg-[var(--studio-panel-2)] text-[var(--studio-muted)]">
              <tr>
                <th scope="col" className="w-[38%] px-2 py-1 font-medium">Path</th>
                <th scope="col" className="w-[30%] px-2 py-1 font-medium">Screen</th>
                <th scope="col" className="px-2 py-1 font-medium">Guard</th>
              </tr>
            </thead>
            <tbody>
              {doc.screens.map((s) => {
                const entry = paths.get(s.id);
                const covering = guards.filter((g) => guardCovers(g, s.id));
                const target = guards.some((g) => g.redirectTo === s.id);
                return (
                  <tr key={s.id} className="border-t border-[var(--studio-border)]">
                    <td className="truncate px-2 py-1.5 font-mono" title={entry?.explicit ? entry.path : `${entry?.path} (derived from the name)`}>
                      {entry?.path}
                      {!entry?.explicit && <span className="ml-1 font-sans text-[10px] text-[var(--studio-muted)]">auto</span>}
                    </td>
                    <td className="truncate px-2 py-1.5" title={s.name}>{s.name}</td>
                    <td className="px-2 py-1.5">
                      {covering.length > 0 ? (
                        <span className="flex min-w-0 items-center gap-1 text-[var(--studio-warn)]" title={`Guarded by ${covering.map((g) => g.name).join(", ")}`}>
                          <ShieldAlert size={11} aria-hidden className="shrink-0" />
                          <span className="truncate">{covering.map((g) => g.name).join(", ")}</span>
                        </span>
                      ) : (
                        <span className="text-[var(--studio-muted)]">{target ? "Redirect target" : "Open"}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] leading-snug text-[var(--studio-muted)]">Edit a path from the Screens sub-tab and the guards from the Guards sub-tab.</p>
      </div>
    </section>
  );
}

/** One plain sentence for a guard: what it blocks, until when, and where it sends the user. */
export function guardSummary(doc: ProjectDocument, g: Guard): string {
  const name = (id: string) => doc.screens.find((s) => s.id === id)?.name ?? "a deleted screen";
  const list = g.scope.screenIds.map(name).join(", ") || "no screen";
  const what = g.scope.mode === "all" ? "every screen" : g.scope.mode === "only" ? list : `every screen except ${list}`;
  return `Blocks ${what} while ${conditionSummary(g.condition, variablesOf(doc))} → sends to ${name(g.redirectTo)}`;
}

/** Guards tab: each guard is a collapsible card summarised in words; expand it to edit. */
export function GuardsSection() {
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const guards = guardsOf(doc);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string, to: boolean) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (to) next.add(id);
      else next.delete(id);
      return next;
    });
  /** A guard reads the app state in the router: only global variables are available. */
  const scope: OperandScope = { variables: variablesOf(doc).filter((v) => v.scope.type === "app"), outputs: [], event: null };
  const screenOptions = plainScreens(doc).map((s) => ({ value: s.id, label: s.name }));
  const add = () => {
    if (!run((d) => addGuard(d)).ok) return;
    const latest = guardsOf(useEditorStore.getState().history.present).at(-1);
    if (latest) toggle(latest.id, true); // a new guard opens so it can be filled in
  };
  return (
    <section aria-label="Guards" className="grid gap-2.5">
      <div className="flex items-center gap-1.5">
        <ShieldCheck size={14} aria-hidden className="shrink-0 text-[var(--studio-accent)]" />
        <h3 className="text-xs font-semibold">Guards</h3>
        <CountBadge>{guards.length}</CountBadge>
        <button type="button" className="studio-btn studio-btn-border ml-auto h-6 shrink-0 px-2" disabled={doc.screens.length < 2} title={doc.screens.length < 2 ? "Add a second screen first" : "Block screens until a condition holds"} onClick={add}>
          <Plus size={12} aria-hidden /> Add guard
        </button>
      </div>
      {guards.length === 0 ? (
        <SectionEmpty icon={ShieldCheck} title="No guards yet">
          A guard sends users to another screen while a condition is true, for example to Login while <code>isLoggedIn</code> is false.
        </SectionEmpty>
      ) : (
        <>
          <ul className="grid gap-2" aria-label="Guards">
            {guards.map((g, i) => (
              <GuardCard key={g.id} guard={g} index={i} count={guards.length} open={open.has(g.id)} onToggle={(to) => toggle(g.id, to)} scope={scope} screens={doc.screens.map((s) => ({ id: s.id, name: s.name }))} redirects={screenOptions} summary={guardSummary(doc, g)} />
            ))}
          </ul>
          <p className="text-[11px] leading-snug text-[var(--studio-muted)]">Checked in list order; the first guard that blocks wins.</p>
        </>
      )}
    </section>
  );
}

function GuardCard({ guard: g, index, count, open, onToggle, scope, screens, redirects, summary }: { guard: Guard; index: number; count: number; open: boolean; onToggle: (open: boolean) => void; scope: OperandScope; screens: { id: string; name: string }[]; redirects: { value: string; label: string }[]; summary: string }) {
  const run = useEditorStore((s) => s.run);
  const bodyId = useId();
  const patch = (p: Parameters<typeof updateGuard>[2]) => run((d) => updateGuard(d, g.id, p));
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <li aria-label={`Guard ${g.name}`} className="studio-card grid min-w-0 gap-1.5">
      <div className="flex items-center gap-0.5">
        <button type="button" className="flex h-7 min-w-0 flex-1 items-center gap-1 rounded text-left" aria-expanded={open} aria-controls={bodyId} aria-label={`${open ? "Collapse" : "Expand"} guard ${g.name}`} onClick={() => onToggle(!open)}>
          <Chevron size={13} aria-hidden className="shrink-0 text-[var(--studio-muted)]" />
          <ShieldCheck size={13} aria-hidden className="shrink-0 text-[var(--studio-accent)]" />
          <span className="truncate text-xs font-semibold">{g.name}</span>
        </button>
        <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0" aria-label={`Move guard ${g.name} up`} disabled={index === 0} onClick={() => run((d) => moveGuard(d, g.id, -1))}>
          <ArrowUp size={12} aria-hidden />
        </button>
        <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0" aria-label={`Move guard ${g.name} down`} disabled={index === count - 1} onClick={() => run((d) => moveGuard(d, g.id, 1))}>
          <ArrowDown size={12} aria-hidden />
        </button>
        <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0" aria-label={`Delete guard ${g.name}`} onClick={() => run((d) => deleteGuard(d, g.id))}>
          <Trash2 size={12} aria-hidden />
        </button>
      </div>
      <p className="pl-1 text-[11px] leading-snug text-[var(--studio-muted)]" data-testid="guard-summary">{summary}</p>
      {open && (
        <div id={bodyId} className="mt-1 grid gap-2.5 border-t border-[var(--studio-border)] pt-2.5">
          <div className="grid gap-1">
            <span className={label}>Name</span>
            <DraftInput label={`Name of guard ${g.name}`} value={g.name} onCommit={(name) => patch({ name })} />
          </div>
          <div className="grid gap-1">
            <span className={label}>Block while</span>
            <ConditionEditor label={`Guard ${g.name} condition`} value={g.condition} scope={scope} onChange={(condition) => patch({ condition })} />
          </div>
          <div className="grid gap-1">
            <span className={label}>Send to</span>
            <SimpleSelect label={`Guard ${g.name} redirect screen`} value={g.redirectTo} options={redirects} onValueChange={(redirectTo) => patch({ redirectTo })} />
          </div>
          <div className="grid gap-1">
            <span className={label}>Applies to</span>
            <SimpleSelect
              label={`Guard ${g.name} scope`}
              value={g.scope.mode}
              options={GUARD_SCOPES.map((m) => ({ value: m, label: SCOPE_LABEL[m] }))}
              onValueChange={(mode) => {
                // A list means the opposite in "only" and "except", so each mode starts afresh with something valid: the first screen that is not the target, or the target itself.
                const start = mode === "only" ? [screens.find((s) => s.id !== g.redirectTo)?.id ?? ""] : [g.redirectTo];
                patch({ scope: { mode: mode as GuardScopeMode, screenIds: mode === "all" ? [] : start } });
              }}
            />
            {g.scope.mode !== "all" && (
              <ul className="grid gap-0.5" aria-label={`Screens of guard ${g.name}`}>
                {screens.map((s) => (
                  <li key={s.id}>
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[var(--studio-accent)]"
                        aria-label={`${s.name} in guard ${g.name}`}
                        checked={g.scope.screenIds.includes(s.id)}
                        onChange={(e) => patch({ scope: { mode: g.scope.mode, screenIds: e.target.checked ? [...g.scope.screenIds, s.id] : g.scope.screenIds.filter((id) => id !== s.id) } })}
                      />
                      {s.name}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-[11px] leading-snug text-[var(--studio-muted)]">The redirect screen itself is never blocked.</p>
        </div>
      )}
    </li>
  );
}
