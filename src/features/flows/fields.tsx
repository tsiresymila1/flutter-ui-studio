"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { COMPARE_OPS, type Condition, type FlowValueType, type Operand, type StateVariable } from "@/core/document";
import { SuggestInput } from "@/features/inspector/suggest";
import { SimpleSelect } from "@/components/ui/select";

/** What an operand can refer to at a given node. */
export type OperandScope = { variables: StateVariable[]; outputs: { name: string; type: FlowValueType }[]; event: FlowValueType | null };

const TYPE_LABEL: Record<FlowValueType, string> = { string: "text", int: "integer", double: "decimal", bool: "yes/no" };
export const typeLabel = (t: FlowValueType) => TYPE_LABEL[t];
export const VALUE_TYPE_OPTIONS = (Object.keys(TYPE_LABEL) as FlowValueType[]).map((t) => ({ value: t, label: TYPE_LABEL[t] }));

const OP_LABEL: Record<(typeof COMPARE_OPS)[number], string> = { eq: "is equal to", ne: "is not equal to", lt: "is less than", le: "is at most", gt: "is greater than", ge: "is at least" };

/** A value source: literal, variable, the event's value, or an earlier call's output. */
export function OperandEditor({ label, value, scope, onChange }: { label: string; value: Operand; scope: OperandScope; onChange: (next: Operand) => void }) {
  const kinds = [
    { value: "value", label: "Value" },
    ...(scope.variables.length > 0 ? [{ value: "variable", label: "Variable" }] : []),
    ...(scope.event ? [{ value: "event", label: `Event value (${typeLabel(scope.event)})` }] : []),
    ...(scope.outputs.length > 0 ? [{ value: "output", label: "Call result" }] : []),
  ];
  const change = (kind: string) => {
    if (kind === "value") onChange({ type: "value", value: "" });
    else if (kind === "variable") onChange({ type: "variable", variableId: scope.variables[0]?.id ?? "" });
    else if (kind === "event") onChange({ type: "event" });
    else onChange({ type: "output", name: scope.outputs[0]?.name ?? "" });
  };
  const literalKind = value.type === "value" ? (typeof value.value === "boolean" ? "bool" : typeof value.value === "number" ? "number" : "text") : null;
  return (
    <div className="grid gap-1">
      <SimpleSelect label={`${label} source`} value={value.type} options={kinds} onValueChange={change} />
      {value.type === "value" && (
        <div className="flex gap-1">
          <div className="w-[88px] shrink-0">
            <SimpleSelect
              label={`${label} value type`}
              value={literalKind ?? "text"}
              options={[{ value: "text", label: "Text" }, { value: "number", label: "Number" }, { value: "bool", label: "Yes/No" }]}
              onValueChange={(k) => onChange({ type: "value", value: k === "number" ? 0 : k === "bool" ? true : "" })}
            />
          </div>
          {typeof value.value === "boolean" ? (
            <div className="min-w-0 flex-1">
              <SimpleSelect label={`${label} value`} value={String(value.value)} options={[{ value: "true", label: "true" }, { value: "false", label: "false" }]} onValueChange={(v) => onChange({ type: "value", value: v === "true" })} />
            </div>
          ) : typeof value.value === "number" ? (
            <input type="number" step="any" className="studio-input h-7 min-w-0 flex-1" aria-label={`${label} value`} value={value.value} onChange={(e) => e.target.value !== "" && onChange({ type: "value", value: Number(e.target.value) })} />
          ) : (
            <SuggestInput className="studio-input h-7 min-w-0 flex-1" aria-label={`${label} value`} placeholder="Text (# for values)" value={value.value} onValueChange={(text) => onChange({ type: "value", value: text })} />
          )}
        </div>
      )}
      {value.type === "variable" && <SimpleSelect label={`${label} variable`} value={value.variableId} options={scope.variables.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(variableId) => onChange({ type: "variable", variableId })} />}
      {value.type === "output" && <SimpleSelect label={`${label} result`} value={value.name} options={scope.outputs.map((o) => ({ value: o.name, label: `${o.name} (${typeLabel(o.type)})` }))} onValueChange={(name) => onChange({ type: "output", name })} />}
    </div>
  );
}

const defaultCompare = (): Condition => ({ type: "compare", left: { type: "value", value: "" }, op: "eq", right: { type: "value", value: "" } });

/** The type an operand has, when it is not a literal (a variable, a call result or the event). */
function operandType(op: Operand, scope: OperandScope): FlowValueType | null {
  if (op.type === "variable") return scope.variables.find((v) => v.id === op.variableId)?.type === "json" ? "string" : ((scope.variables.find((v) => v.id === op.variableId)?.type as FlowValueType | undefined) ?? null);
  if (op.type === "output") return scope.outputs.find((o) => o.name === op.name)?.type ?? null;
  if (op.type === "event") return scope.event;
  return null;
}

/** A literal that fits `type`, keeping the current one when it already does (a number literal fits int and decimal). */
function literalFitting(literal: Operand, type: FlowValueType): Operand {
  if (literal.type !== "value") return literal;
  const kind = typeof literal.value === "boolean" ? "bool" : typeof literal.value === "number" ? "number" : "text";
  const want = type === "bool" ? "bool" : type === "string" ? "text" : "number";
  return kind === want ? literal : { type: "value", value: want === "bool" ? false : want === "number" ? 0 : "" };
}

/** One comparison row, with an optional "not". Choosing a variable (or result) on one side makes a literal on the other side match its type, so the comparison stays valid. Deeper nesting is kept as is. */
function CompareRow({ label, item, scope, onChange, onRemove }: { label: string; item: Condition; scope: OperandScope; onChange: (c: Condition) => void; onRemove?: () => void }) {
  const negated = item.type === "not";
  const inner = item.type === "not" ? item.item : item;
  if (inner.type !== "compare") return <p className="text-[11px] text-[var(--studio-muted)]">Complex condition (nested groups): kept as is.</p>;
  const set = (c: Condition) => onChange(negated ? { type: "not", item: c } : c);
  return (
    <div className="grid gap-1.5 rounded border border-[var(--studio-border)] p-1.5">
      <OperandEditor label={`${label} left`} value={inner.left} scope={scope} onChange={(left) => { const t = operandType(left, scope); set({ ...inner, left, right: t ? literalFitting(inner.right, t) : inner.right }); }} />
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">
          <SimpleSelect label={`${label} comparison`} value={inner.op} options={COMPARE_OPS.map((o) => ({ value: o, label: OP_LABEL[o] }))} onValueChange={(op) => set({ ...inner, op: op as (typeof COMPARE_OPS)[number] })} />
        </div>
        <label className="flex shrink-0 items-center gap-1 text-[11px] text-[var(--studio-muted)]">
          <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--studio-accent)]" aria-label={`${label} negate`} checked={negated} onChange={(e) => onChange(e.target.checked ? { type: "not", item: inner } : inner)} />
          not
        </label>
        {onRemove && (
          <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]" aria-label={`Remove ${label}`} onClick={onRemove}>
            <Trash2 size={12} aria-hidden />
          </button>
        )}
      </div>
      <OperandEditor label={`${label} right`} value={inner.right} scope={scope} onChange={(right) => { const t = operandType(right, scope); set({ ...inner, right, left: t ? literalFitting(inner.left, t) : inner.left }); }} />
    </div>
  );
}

/** Condition builder: one comparison, or several joined by "all" / "any". */
export function ConditionEditor({ label, value, scope, onChange }: { label: string; value: Condition; scope: OperandScope; onChange: (c: Condition) => void }): ReactNode {
  if (value.type === "and" || value.type === "or") {
    const items = value.items;
    const replace = (i: number, c: Condition) => onChange({ ...value, items: items.map((x, j) => (j === i ? c : x)) });
    const remove = (i: number) => {
      const rest = items.filter((_, j) => j !== i);
      onChange(rest.length === 1 ? rest[0] : { ...value, items: rest });
    };
    return (
      <div className="grid gap-1.5">
        <SimpleSelect label={`${label} join`} value={value.type} options={[{ value: "and", label: "All of these are true" }, { value: "or", label: "Any of these is true" }]} onValueChange={(t) => onChange({ type: t as "and" | "or", items })} />
        {items.map((item, i) => (
          <CompareRow key={i} label={`${label} ${i + 1}`} item={item} scope={scope} onChange={(c) => replace(i, c)} onRemove={() => remove(i)} />
        ))}
        {items.length < 10 && (
          <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={`Add ${label} row`} onClick={() => onChange({ ...value, items: [...items, defaultCompare()] })}>
            <Plus size={12} aria-hidden /> Add condition
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="grid gap-1.5">
      <CompareRow label={label} item={value} scope={scope} onChange={onChange} />
      <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={`Add ${label} row`} onClick={() => onChange({ type: "and", items: [value, defaultCompare()] })}>
        <Plus size={12} aria-hidden /> Add condition
      </button>
    </div>
  );
}

/** Commits on blur or Enter: a half-typed identifier is not valid yet. */
export function DraftInput({ label, value, onCommit, mono, placeholder, max }: { label: string; value: string; onCommit: (v: string) => void; mono?: boolean; placeholder?: string; max?: number }) {
  return <DraftField label={label} value={value} onCommit={onCommit} mono={mono} placeholder={placeholder} max={max} />;
}
function DraftField({ label, value, onCommit, mono, placeholder, max }: { label: string; value: string; onCommit: (v: string) => void; mono?: boolean; placeholder?: string; max?: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  const finish = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return (
    <input
      className={`studio-input h-7 min-w-0 flex-1 ${mono ? "font-mono" : ""}`}
      aria-label={label}
      placeholder={placeholder}
      maxLength={max}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}
