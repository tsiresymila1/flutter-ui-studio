"use client";

import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { addVariable, deleteVariable, updateVariable } from "@/core/commands";
import { STATE_VARIABLE_TYPES, countVariableUses, defaultInitial, valueMatchesType, variablesOf, type StateScope, type StateVariable, type StateVariableType } from "@/core/document";
import { SimpleSelect } from "@/components/ui/select";
import { PanelHeader } from "@/shared/ui";
import { ConnectionsSection } from "./ConnectionsSection";
import { DependenciesSection } from "./DependenciesSection";
import { FunctionsSection } from "./FunctionsSection";
import { selectDoc, useEditorStore } from "./store";

const TYPE_LABELS: Record<StateVariableType, string> = { string: "Text", int: "Integer", double: "Decimal", bool: "Yes/No", json: "JSON" };

function scopeValue(scope: StateScope): string {
  return scope.type === "app" ? "app" : scope.type === "screen" ? `screen:${scope.screenId}` : `component:${scope.componentId}`;
}
const parseScope = (value: string): StateScope => (value === "app" ? { type: "app" } : value.startsWith("screen:") ? { type: "screen", screenId: value.slice(7) } : { type: "component", componentId: value.slice(10) });
const sameScope = (a: StateScope, b: StateScope) => scopeValue(a) === scopeValue(b);

/** Name input that commits on blur/Enter (a half-typed name is not a valid identifier yet). */
function NameInput({ variable, onCommit }: { variable: StateVariable; onCommit: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const finish = () => {
    if (draft !== null && draft !== variable.name) onCommit(draft);
    setDraft(null);
  };
  return (
    <input
      className="studio-input min-w-0 flex-1 font-mono"
      aria-label={`Name of variable ${variable.name}`}
      value={draft ?? variable.name}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}

/** A JSON variable starts from JSON text; it is saved only while it parses. */
function JsonInitial({ variable, onCommit }: { variable: StateVariable; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? String(variable.initial);
  const valid = valueMatchesType("json", text);
  return (
    <input
      className="studio-input min-w-0 flex-1 font-mono"
      aria-label={`Initial value of ${variable.name}`}
      aria-invalid={valid ? undefined : true}
      title={valid ? "JSON text: null, [], {\"a\": 1}" : "Not valid JSON yet"}
      value={text}
      onChange={(e) => {
        setDraft(e.target.value);
        if (valueMatchesType("json", e.target.value)) onCommit(e.target.value);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

function InitialInput({ variable, onCommit }: { variable: StateVariable; onCommit: (value: string | number | boolean) => void }) {
  if (variable.type === "json") return <JsonInitial variable={variable} onCommit={onCommit} />;
  if (variable.type === "bool") {
    return (
      <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label={`Initial value of ${variable.name}`} checked={variable.initial === true} onChange={(e) => onCommit(e.target.checked)} />
    );
  }
  return (
    <input
      className="studio-input min-w-0 flex-1"
      type={variable.type === "string" ? "text" : "number"}
      step={variable.type === "int" ? 1 : "any"}
      aria-label={`Initial value of ${variable.name}`}
      value={String(variable.initial)}
      onChange={(e) => {
        if (variable.type === "string") onCommit(e.target.value);
        else if (e.target.value !== "") onCommit(Number(e.target.value));
      }}
    />
  );
}

/** One variable: name, type, scope, initial value, usage. */
function VariableCard({ variable: v, scopes }: { variable: StateVariable; scopes: { value: string; label: string }[] }) {
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const uses = countVariableUses(doc, v);
  return (
    <li aria-label={`Variable ${v.name}`} className="grid gap-1.5 rounded border border-[var(--studio-border)] p-2">
      <div className="flex items-center gap-1.5">
        <NameInput variable={v} onCommit={(name) => run((d) => updateVariable(d, v.id, { name }))} />
        <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0" aria-label={`Delete variable ${v.name}`} onClick={() => run((d) => deleteVariable(d, v.id))}>
          <Trash2 size={12} aria-hidden />
        </button>
      </div>
      <div className="grid grid-cols-[1fr_1fr] gap-1.5">
        <SimpleSelect
          label={`Type of ${v.name}`}
          value={v.type}
          options={STATE_VARIABLE_TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] }))}
          onValueChange={(type) => run((d) => updateVariable(d, v.id, { type: type as StateVariableType, initial: defaultInitial(type as StateVariableType) }))}
        />
        <SimpleSelect label={`Scope of ${v.name}`} value={scopeValue(v.scope)} options={scopes} onValueChange={(scope) => run((d) => updateVariable(d, v.id, { scope: parseScope(scope) }))} />
      </div>
      <div className="flex items-center gap-2 text-xs text-[var(--studio-muted)]">
        <span className="shrink-0">Initial</span>
        <InitialInput variable={v} onCommit={(initial) => run((d) => updateVariable(d, v.id, { initial }))} />
      </div>
      {v.scope.type === "app" && v.type !== "json" && (
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label={`Keep ${v.name} between launches`} checked={v.persist === true} onChange={(e) => run((d) => updateVariable(d, v.id, { persist: e.target.checked }))} />
          Keep between launches (secure storage)
        </label>
      )}
      <p className="text-[11px] text-[var(--studio-muted)]">
        {uses === 0 ? "Not used yet" : `Used ${uses} time${uses === 1 ? "" : "s"}`}
        {v.scope.type === "screen" ? " · resets when its screen closes" : v.scope.type === "component" ? " · one copy per instance" : ""}
      </p>
    </li>
  );
}

/** A collapsible group of the variables of one scope, with its own "Add". */
function ScopeGroup({ title, hint, scope, scopes, variables, defaultOpen }: { title: string; hint: string; scope: StateScope; scopes: { value: string; label: string }[]; variables: StateVariable[]; defaultOpen: boolean }) {
  const run = useEditorStore((s) => s.run);
  const all = variablesOf(useEditorStore(selectDoc));
  const [open, setOpen] = useState(defaultOpen);
  const taken = new Set(all.map((v) => v.name));
  const nextName = () => {
    for (let i = 1; ; i += 1) if (!taken.has(`variable${i}`)) return `variable${i}`;
  };
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section aria-label={`${title} variables`} className="mb-3">
      <div className="flex items-center justify-between gap-1">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-1 text-left" aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} ${title}`} onClick={() => setOpen(!open)}>
          <Chevron size={13} aria-hidden className="shrink-0 text-[var(--studio-muted)]" />
          <h3 className="studio-section-title truncate">{title}</h3>
          <span className="shrink-0 text-[11px] text-[var(--studio-muted)]">{variables.length}</span>
        </button>
        <button type="button" className="studio-btn studio-btn-border shrink-0" aria-label={`Add variable to ${title}`} onClick={() => { if (run((d) => addVariable(d, { name: nextName(), type: "string", scope })).ok) setOpen(true); }}>
          <Plus size={13} aria-hidden /> Add
        </button>
      </div>
      {open && (
        <div className="mt-1.5 grid gap-2">
          {variables.length === 0 && <p className="text-[11px] leading-snug text-[var(--studio-muted)]">{hint}</p>}
          {variables.length > 0 && (
            <ul className="grid gap-2">
              {variables.map((v) => (
                <VariableCard key={v.id} variable={v} scopes={scopes} />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Logic tab: variables grouped by scope (global, one group per screen, one per component), then the functions.
 * Global state is shared by the whole app; a screen's resets when it closes; a component's has one copy per instance.
 */
export function StatePanel() {
  const doc = useEditorStore(selectDoc);
  const variables = variablesOf(doc);
  const scopes = [
    { value: "app", label: "Global" },
    ...doc.screens.map((s) => ({ value: `screen:${s.id}`, label: `Screen: ${s.name}` })),
    ...doc.components.map((c) => ({ value: `component:${c.id}`, label: `Component: ${c.name}` })),
  ];
  const of = (scope: StateScope) => variables.filter((v) => sameScope(v.scope, scope));
  const globals = of({ type: "app" });
  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Logic" />
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-3">
        <ScopeGroup title="Global" hint="Shared by the whole app. Use for the signed-in user, settings, a cart…" scope={{ type: "app" }} scopes={scopes} variables={globals} defaultOpen />
        <p className="studio-section-title mb-1.5 mt-4">By screen</p>
        {doc.screens.map((s, i) => {
          const scope: StateScope = { type: "screen", screenId: s.id };
          const own = of(scope);
          return <ScopeGroup key={s.id} title={s.name} hint="Only this screen can use these. They reset when the screen closes." scope={scope} scopes={scopes} variables={own} defaultOpen={own.length > 0 || i === 0} />;
        })}
        <p className="studio-section-title mb-1.5 mt-4">By component</p>
        {doc.components.length === 0 && <p className="mb-3 text-[11px] text-[var(--studio-muted)]">Create a component to give it its own state.</p>}
        {doc.components.map((c) => {
          const scope: StateScope = { type: "component", componentId: c.id };
          const own = of(scope);
          return <ScopeGroup key={c.id} title={c.name} hint="Only this component can use these. Each instance has its own copy." scope={scope} scopes={scopes} variables={own} defaultOpen={own.length > 0} />;
        })}
        <FunctionsSection />
        <ConnectionsSection />
        <DependenciesSection />
      </div>
    </div>
  );
}
