"use client";

import { ArrowDown, ArrowUp, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { addGuard, deleteGuard, moveGuard, setRoutingScreen, updateGuard } from "@/core/commands";
import { GUARD_SCOPES, guardsOf, routeParams, variablesOf, type Guard, type GuardScopeMode } from "@/core/document";
import { SimpleSelect } from "@/components/ui/select";
import { ConditionEditor, DraftInput, type OperandScope } from "@/features/flows/fields";
import { selectDoc, useEditorStore } from "./store";

const SCOPE_LABEL: Record<GuardScopeMode, string> = { all: "Every screen", only: "Only these screens", except: "Every screen except these" };
const NONE = "__none__";

/** Route guards ("only if logged in"), the 404 screen and the error screen. */
export function RoutingSection() {
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const guards = guardsOf(doc);
  /** A guard reads the app state in the router: only global variables are available. */
  const scope: OperandScope = { variables: variablesOf(doc).filter((v) => v.scope.type === "app"), outputs: [], event: null };
  // A screen that needs route parameters cannot be a redirect, 404 or error target (nothing to fill them with).
  const plain = doc.screens.filter((s) => !s.route || routeParams(s.route).length === 0);
  const screenOptions = plain.map((s) => ({ value: s.id, label: s.name }));
  const orNone = [{ value: NONE, label: "None (Flutter's default)" }, ...screenOptions];

  return (
    <section aria-label="Routing" className="border-t border-[var(--studio-border)] p-2">
      <h3 className="studio-section-title mb-1 flex items-center gap-1.5">
        <ShieldCheck size={13} aria-hidden /> Routing
      </h3>
      <div className="mb-3 grid grid-cols-[84px_1fr] items-center gap-x-2 gap-y-1.5 text-xs">
        <span className="text-[var(--studio-muted)]">404 screen</span>
        <SimpleSelect label="404 screen" value={doc.routing?.notFoundScreenId ?? NONE} options={orNone} onValueChange={(id) => run((d) => setRoutingScreen(d, "notFound", id === NONE ? undefined : id))} />
        <span className="text-[var(--studio-muted)]">Error screen</span>
        <SimpleSelect label="Error screen" value={doc.routing?.errorScreenId ?? NONE} options={orNone} onValueChange={(id) => run((d) => setRoutingScreen(d, "error", id === NONE ? undefined : id))} />
      </div>
      <p className="mb-3 text-[11px] text-[var(--studio-muted)]">The 404 screen shows for a path no screen has. The error screen replaces Flutter&rsquo;s red build-error widget in release builds.</p>

      <div className="mb-1 flex items-center justify-between">
        <h4 className="studio-section-title">Guards</h4>
        <button type="button" className="studio-btn studio-btn-border" disabled={doc.screens.length < 2} title={doc.screens.length < 2 ? "Add a second screen first" : "Block screens until a condition holds"} onClick={() => run((d) => addGuard(d))}>
          <Plus size={13} aria-hidden /> Add guard
        </button>
      </div>
      {guards.length === 0 && <p className="text-[11px] text-[var(--studio-muted)]">No guards. A guard sends users to another screen while a condition is true, for example to Login while <code>isLoggedIn</code> is false.</p>}
      <ul className="grid gap-2" aria-label="Guards">
        {guards.map((g, i) => (
          <GuardCard key={g.id} guard={g} index={i} count={guards.length} scope={scope} screens={doc.screens.map((s) => ({ id: s.id, name: s.name }))} redirects={screenOptions} />
        ))}
      </ul>
    </section>
  );
}

function GuardCard({ guard: g, index, count, scope, screens, redirects }: { guard: Guard; index: number; count: number; scope: OperandScope; screens: { id: string; name: string }[]; redirects: { value: string; label: string }[] }) {
  const run = useEditorStore((s) => s.run);
  const patch = (p: Parameters<typeof updateGuard>[2]) => run((d) => updateGuard(d, g.id, p));
  return (
    <li aria-label={`Guard ${g.name}`} className="grid gap-2 rounded border border-[var(--studio-border)] p-2">
      <div className="flex items-center gap-1">
        <DraftInput label={`Name of guard ${g.name}`} value={g.name} onCommit={(name) => patch({ name })} />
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
      <div className="grid gap-1">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">Block while</span>
        <ConditionEditor label={`Guard ${g.name} condition`} value={g.condition} scope={scope} onChange={(condition) => patch({ condition })} />
      </div>
      <div className="grid gap-1">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">Send to</span>
        <SimpleSelect label={`Guard ${g.name} redirect screen`} value={g.redirectTo} options={redirects} onValueChange={(redirectTo) => patch({ redirectTo })} />
      </div>
      <div className="grid gap-1">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">Applies to</span>
        <SimpleSelect label={`Guard ${g.name} scope`} value={g.scope.mode} options={GUARD_SCOPES.map((m) => ({ value: m, label: SCOPE_LABEL[m] }))} onValueChange={(mode) => {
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
      <p className="text-[11px] text-[var(--studio-muted)]">The redirect screen itself is never blocked. Checked in list order; the first guard that blocks wins.</p>
    </li>
  );
}
