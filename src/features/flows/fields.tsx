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

/** One comparison row. Choosing a variable (or result) on one side makes the literal on the other side match its type. */
function CompareRow({ label, item, scope, onChange }: { label: string; item: Extract<Condition, { type: "compare" }>; scope: OperandScope; onChange: (c: Condition) => void }) {
  return (
    <div className="grid gap-1.5 rounded border border-[var(--studio-border)] p-1.5">
      <OperandEditor label={`${label} left`} value={item.left} scope={scope} onChange={(left) => { const t = operandType(left, scope); onChange({ ...item, left, right: t ? literalFitting(item.right, t) : item.right }); }} />
      <div className="min-w-0">
        <SimpleSelect label={`${label} comparison`} value={item.op} options={COMPARE_OPS.map((o) => ({ value: o, label: OP_LABEL[o] }))} onValueChange={(op) => onChange({ ...item, op: op as (typeof COMPARE_OPS)[number] })} />
      </div>
      <OperandEditor label={`${label} right`} value={item.right} scope={scope} onChange={(right) => { const t = operandType(right, scope); onChange({ ...item, right, left: t ? literalFitting(item.left, t) : item.left }); }} />
    </div>
  );
}

/**
 * Condition builder: a comparison, optionally negated, or a nested group joined by "all" / "any".
 * Every item of a group is itself editable — a group, a `not`, or a comparison — so `and` and `or` can be chained.
 */
export function ConditionEditor({ label, value, scope, onChange, depth = 0 }: { label: string; value: Condition; scope: OperandScope; onChange: (c: Condition) => void; depth?: number }): ReactNode {
  const negated = value.type === "not";
  const inner = negated ? value.item : value;
  const set = (c: Condition) => onChange(negated ? { type: "not", item: c } : c);
  const negate = (on: boolean) => onChange(on ? { type: "not", item: inner } : inner);
  const canNest = depth < 3;
  const negateBox = (testId: string) => (
    <label className="flex shrink-0 items-center gap-1 text-[11px] text-[var(--studio-muted)]">
      <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--studio-accent)]" aria-label={`${label} negate`} data-testid={testId} checked={negated} onChange={(e) => negate(e.target.checked)} />
      not
    </label>
  );
  if (inner.type === "and" || inner.type === "or") {
    const items = inner.items;
    const replace = (i: number, c: Condition) => set({ ...inner, items: items.map((x, j) => (j === i ? c : x)) });
    const remove = (i: number) => {
      const rest = items.filter((_, j) => j !== i);
      set(rest.length === 1 ? rest[0] : { ...inner, items: rest });
    };
    return (
      <div className="grid gap-1.5 rounded border border-[var(--studio-border)] p-1.5">
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <SimpleSelect label={`${label} join`} value={inner.type} options={[{ value: "and", label: "All of these are true" }, { value: "or", label: "Any of these is true" }]} onValueChange={(t) => set({ type: t as "and" | "or", items })} />
          </div>
          {negateBox(`negate-${label}`)}
        </div>
        {items.map((item, i) => (
          <div key={i} className="grid gap-1 rounded border border-[var(--studio-border)] p-1.5">
            <ConditionEditor label={`${label} ${i + 1}`} value={item} scope={scope} onChange={(c) => replace(i, c)} depth={depth + 1} />
            <button type="button" className="studio-btn studio-icon-btn h-5 w-5 justify-self-end text-[var(--studio-muted)]" aria-label={`Remove ${label} ${i + 1}`} onClick={() => remove(i)}>
              <Trash2 size={11} aria-hidden />
            </button>
          </div>
        ))}
        {canNest && (
          <div className="flex gap-1">
            <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={`Add ${label} row`} onClick={() => set({ ...inner, items: [...items, defaultCompare()] })}>
              <Plus size={12} aria-hidden /> Add condition
            </button>
            {items.length < 10 && (
              <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={`Add ${label} group`} onClick={() => set({ ...inner, items: [...items, { type: "and", items: [defaultCompare(), defaultCompare()] }] })}>
                <Plus size={12} aria-hidden /> Add group
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
  if (inner.type !== "compare") return <p className="text-[11px] text-[var(--studio-muted)]">Complex condition: kept as is.</p>;
  return (
    <div className="grid gap-1.5">
      <CompareRow label={label} item={inner} scope={scope} onChange={set} />
      {negateBox(`negate-${label}`)}
      {canNest && (
        <div className="flex gap-1">
          <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={`Add ${label} row`} onClick={() => onChange({ type: "and", items: [inner, defaultCompare()] })}>
            <Plus size={12} aria-hidden /> And
          </button>
          <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={`Add ${label} or group`} onClick={() => onChange({ type: "or", items: [inner, defaultCompare()] })}>
            <Plus size={12} aria-hidden /> Or
          </button>
        </div>
      )}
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
