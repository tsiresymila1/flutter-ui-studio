"use client";

import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { COMPARE_OPS, type Condition, type FlowValueType, type Operand, type StateVariable } from "@/core/document";

/** What an operand can refer to at this point of a flow. Native selects: Radix menus cannot open above a modal <dialog>. */
export type OperandScope = { variables: StateVariable[]; outputs: { name: string; type: FlowValueType }[]; event: FlowValueType | null };

export function NativeSelect({ label, value, options, onChange, className }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; className?: string }) {
  return (
    <select aria-label={label} className={`studio-input h-7 ${className ?? ""}`} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

const TYPE_LABEL: Record<FlowValueType, string> = { string: "text", int: "integer", double: "decimal", bool: "yes/no" };
export const typeLabel = (t: FlowValueType) => TYPE_LABEL[t];

const OP_LABEL: Record<(typeof COMPARE_OPS)[number], string> = { eq: "is equal to", ne: "is not equal to", lt: "is less than", le: "is at most", gt: "is greater than", ge: "is at least" };

/** A value source: literal, variable, the event's value, or an earlier call's output. */
export function OperandEditor({ label, value, scope, onChange }: { label: string; value: Operand; scope: OperandScope; onChange: (next: Operand) => void }) {
  const kinds = [
    { value: "value", label: "Value" },
    ...(scope.variables.length > 0 ? [{ value: "variable", label: "Variable" }] : []),
    ...(scope.event ? [{ value: "event", label: `Event value (${typeLabel(scope.event)})` }] : []),
    ...(scope.outputs.length > 0 ? [{ value: "output", label: "Call output" }] : []),
  ];
  const change = (kind: string) => {
    if (kind === "value") onChange({ type: "value", value: "" });
    else if (kind === "variable") onChange({ type: "variable", variableId: scope.variables[0]?.id ?? "" });
    else if (kind === "event") onChange({ type: "event" });
    else onChange({ type: "output", name: scope.outputs[0]?.name ?? "" });
  };
  const literalKind = value.type === "value" ? (typeof value.value === "boolean" ? "bool" : typeof value.value === "number" ? "number" : "text") : null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      <NativeSelect label={`${label} source`} value={value.type} options={kinds} onChange={change} className="w-[110px] shrink-0" />
      {value.type === "value" && (
        <>
          <NativeSelect
            label={`${label} value type`}
            value={literalKind ?? "text"}
            options={[
              { value: "text", label: "Text" },
              { value: "number", label: "Number" },
              { value: "bool", label: "Yes/No" },
            ]}
            onChange={(k) => onChange({ type: "value", value: k === "number" ? 0 : k === "bool" ? true : "" })}
            className="w-[78px] shrink-0"
          />
          {typeof value.value === "boolean" ? (
            <NativeSelect label={`${label} value`} value={String(value.value)} options={[{ value: "true", label: "true" }, { value: "false", label: "false" }]} onChange={(v) => onChange({ type: "value", value: v === "true" })} className="w-[70px]" />
          ) : typeof value.value === "number" ? (
            <input type="number" step="any" className="studio-input h-7 min-w-0 flex-1" aria-label={`${label} value`} value={value.value} onChange={(e) => e.target.value !== "" && onChange({ type: "value", value: Number(e.target.value) })} />
          ) : (
            <input className="studio-input h-7 min-w-0 flex-1" aria-label={`${label} value`} value={value.value} onChange={(e) => onChange({ type: "value", value: e.target.value })} />
          )}
        </>
      )}
      {value.type === "variable" && (
        <NativeSelect label={`${label} variable`} value={value.variableId} options={scope.variables.map((v) => ({ value: v.id, label: v.name }))} onChange={(variableId) => onChange({ type: "variable", variableId })} className="min-w-0 flex-1" />
      )}
      {value.type === "output" && (
        <NativeSelect label={`${label} output`} value={value.name} options={scope.outputs.map((o) => ({ value: o.name, label: `${o.name} (${typeLabel(o.type)})` }))} onChange={(name) => onChange({ type: "output", name })} className="min-w-0 flex-1" />
      )}
    </div>
  );
}

const defaultCompare = (): Condition => ({ type: "compare", left: { type: "value", value: "" }, op: "eq", right: { type: "value", value: "" } });

/** One comparison row, with an optional "not". Anything deeper than that is shown read-only. */
function CompareRow({ label, item, scope, onChange, onRemove }: { label: string; item: Condition; scope: OperandScope; onChange: (c: Condition) => void; onRemove?: () => void }) {
  const negated = item.type === "not";
  const inner = item.type === "not" ? item.item : item;
  if (inner.type !== "compare") return <p className="text-[11px] text-[var(--studio-muted)]">Complex condition (nested groups): kept as is.</p>;
  const set = (c: Condition) => onChange(negated ? { type: "not", item: c } : c);
  return (
    <div className="grid gap-1 rounded border border-[var(--studio-border)] p-1.5">
      <OperandEditor label={`${label} left`} value={inner.left} scope={scope} onChange={(left) => set({ ...inner, left })} />
      <div className="flex items-center gap-1">
        <NativeSelect label={`${label} comparison`} value={inner.op} options={COMPARE_OPS.map((o) => ({ value: o, label: OP_LABEL[o] }))} onChange={(op) => set({ ...inner, op: op as (typeof COMPARE_OPS)[number] })} className="min-w-0 flex-1" />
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
      <OperandEditor label={`${label} right`} value={inner.right} scope={scope} onChange={(right) => set({ ...inner, right })} />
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
        <NativeSelect
          label={`${label} join`}
          value={value.type}
          options={[{ value: "and", label: "All of these are true" }, { value: "or", label: "Any of these is true" }]}
          onChange={(t) => onChange({ type: t as "and" | "or", items })}
        />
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

