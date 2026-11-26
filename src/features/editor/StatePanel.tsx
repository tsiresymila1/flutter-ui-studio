"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { addVariable, deleteVariable, updateVariable } from "@/core/commands";
import { STATE_VARIABLE_TYPES, countVariableUses, defaultInitial, variablesOf, type StateScope, type StateVariable, type StateVariableType } from "@/core/document";
import { SimpleSelect } from "@/components/ui/select";
import { PanelHeader } from "@/shared/ui";
import { FunctionsSection } from "./FunctionsSection";
import { selectDoc, useEditorStore } from "./store";

const TYPE_LABELS: Record<StateVariableType, string> = { string: "Text", int: "Integer", double: "Decimal", bool: "Yes/No" };

function scopeValue(scope: StateScope): string {
  return scope.type === "app" ? "app" : `screen:${scope.screenId}`;
}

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

function InitialInput({ variable, onCommit }: { variable: StateVariable; onCommit: (value: string | number | boolean) => void }) {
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

/** App state: typed variables that widgets bind to and actions read/write. Exported as Riverpod providers. */
export function StatePanel() {
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const variables = variablesOf(doc);
  const scopes = [{ value: "app", label: "App" }, ...doc.screens.map((s) => ({ value: `screen:${s.id}`, label: `Screen: ${s.name}` }))];
  const nextName = () => {
    const taken = new Set(variables.map((v) => v.name));
    for (let i = 1; ; i += 1) if (!taken.has(`variable${i}`)) return `variable${i}`;
  };

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Logic" />
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="studio-section-title">Variables</h3>
          <button type="button" className="studio-btn studio-btn-border" aria-label="Add variable" onClick={() => run((d) => addVariable(d, { name: nextName(), type: "string" }))}>
            <Plus size={13} aria-hidden /> Add
          </button>
        </div>
        {variables.length === 0 && (
          <p className="text-xs leading-relaxed text-[var(--studio-muted)]">
            Variables hold values your app reads and changes. Bind a TextField, Switch, Checkbox, Slider or RadioGroup to one, show it in a Text with <code>{"{{state.name}}"}</code>, pass it to a function, or change it with a <b>Set variable</b> action. They export as Riverpod providers.
          </p>
        )}
        <ul className="grid gap-3">
          {variables.map((v) => {
            const uses = countVariableUses(doc, v);
            return (
              <li key={v.id} aria-label={`Variable ${v.name}`} className="grid gap-1.5 rounded border border-[var(--studio-border)] p-2">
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
                  <SimpleSelect
                    label={`Scope of ${v.name}`}
                    value={scopeValue(v.scope)}
                    options={scopes}
                    onValueChange={(scope) => run((d) => updateVariable(d, v.id, { scope: scope === "app" ? { type: "app" } : { type: "screen", screenId: scope.slice(7) } }))}
                  />
                </div>
                <div className="flex items-center gap-2 text-xs text-[var(--studio-muted)]">
                  <span className="shrink-0">Initial</span>
                  <InitialInput variable={v} onCommit={(initial) => run((d) => updateVariable(d, v.id, { initial }))} />
                </div>
                <p className="text-[11px] text-[var(--studio-muted)]">
                  {uses === 0 ? "Not used yet" : `Used ${uses} time${uses === 1 ? "" : "s"}`}
                  {v.scope.type === "screen" ? " · resets when its screen closes" : ""}
                </p>
              </li>
            );
          })}
        </ul>
        <FunctionsSection />
      </div>
    </div>
  );
}
