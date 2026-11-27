"use client";

import { GitBranch, Plus, Trash2 } from "lucide-react";
import { useMemo } from "react";
import { ELSE_MODES, ELSE_MODE_LABEL, type Condition, type ElseMode, type StateVariable, type Visibility } from "@/core/document";
import { SimpleSelect } from "@/components/ui/select";
import { ConditionEditor, type OperandScope } from "@/features/flows/fields";
import { useVisibleVariables } from "./variables";

/** A comparison of the first variable that is true "now": a valid starting point the user then edits. */
export function defaultCondition(variables: readonly StateVariable[]): Condition | null {
  const v = variables.find((x) => x.type !== "json");
  if (!v) return null;
  const value = v.type === "bool" ? true : v.type === "string" ? "" : 0;
  return { type: "compare", left: { type: "variable", variableId: v.id }, op: "eq", right: { type: "value", value } };
}

const literalFor = (type: StateVariable["type"]): string | number | boolean => (type === "bool" ? true : type === "string" ? "" : 0);

/** When one side is a variable and the other a literal of another type (the variable was just changed), the literal takes the variable's type. */
export function alignCondition(c: Condition, variables: readonly StateVariable[]): Condition {
  if (c.type === "not") return { type: "not", item: alignCondition(c.item, variables) };
  if (c.type === "and" || c.type === "or") return { ...c, items: c.items.map((i) => alignCondition(i, variables)) };
  const typeOf = (o: Condition & { type: "compare" }, side: "left" | "right") => {
    const op = o[side];
    return op.type === "variable" ? variables.find((v) => v.id === op.variableId)?.type : undefined;
  };
  const kind = (v: string | number | boolean) => (typeof v === "string" ? "string" : typeof v === "boolean" ? "bool" : "number");
  const fits = (type: StateVariable["type"], v: string | number | boolean) => kind(v) === (type === "int" || type === "double" ? "number" : type);
  for (const [varSide, litSide] of [["left", "right"], ["right", "left"]] as const) {
    const type = typeOf(c, varSide);
    const lit = c[litSide];
    if (type && lit.type === "value" && !fits(type, lit.value)) return { ...c, [litSide]: { type: "value", value: literalFor(type) } };
  }
  return c;
}

/** The variables a condition on the selected widget can use: everything visible here that holds a plain value. */
export function useConditionScope(): { scope: OperandScope; usable: StateVariable[] } {
  const visible = useVisibleVariables();
  return useMemo(() => {
    const usable = visible.filter((v) => v.type !== "json");
    return { scope: { variables: usable, outputs: [], event: null }, usable };
  }, [visible]);
}

export const NO_VARIABLES = "Add a variable in the State tab first: conditions compare variables.";

/**
 * The editor of one visibility condition, shared by widgets and by the screen chrome: "Show only when…" while there is none,
 * otherwise the condition builder, the Otherwise choice (only where a widget can keep its space) and "Always show".
 * `subject` names what the condition is on in the accessible labels (a widget by default).
 */
export function ConditionPanel({
  value,
  elseModes = ELSE_MODES,
  subject,
  onChange,
  onElse,
}: {
  value: Visibility | undefined;
  /** The Otherwise choices; without `onElse` the choice is not shown (screen chrome can only be removed). */
  elseModes?: readonly ElseMode[];
  subject?: string;
  onChange: (next: Visibility | undefined) => void;
  onElse?: (mode: ElseMode) => void;
}) {
  const { scope, usable } = useConditionScope();
  const start = defaultCondition(usable);
  const name = subject ?? "this widget";
  const options = elseModes.map((m) => ({ value: m, label: ELSE_MODE_LABEL[m] }));
  const commit = (next: Visibility | undefined) => onChange(next ? { ...next, when: alignCondition(next.when, usable) } : next);
  if (!value) {
    return (
      <button
        type="button"
        className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]"
        aria-label={subject ? `Show ${subject} only when a condition holds` : "Show only when a condition holds"}
        disabled={start === null}
        title={start === null ? NO_VARIABLES : `Show ${name} only while a condition on your variables holds`}
        onClick={() => start && commit({ when: start, else: "remove" })}
      >
        <Plus size={12} aria-hidden /> Show only when…
      </button>
    );
  }
  return (
    <div className="grid gap-1.5">
      <p className="text-[11px] text-[var(--studio-muted)]">Shown only when:</p>
      <ConditionEditor label={subject ? `${subject} visible when` : "Visible when"} value={value.when} scope={scope} onChange={(when) => commit({ ...value, when })} />
      {options.length > 0 && onElse && (
        <div className="grid grid-cols-[84px_1fr] items-center gap-x-2">
          <span className="text-xs text-[var(--studio-muted)]">Otherwise</span>
          <SimpleSelect label={subject ? `${subject} otherwise` : "Otherwise"} value={value.else} options={options} onValueChange={(m) => onElse(m as ElseMode)} />
        </div>
      )}
      <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={subject ? `Always show ${subject}` : "Always show this widget"} onClick={() => commit(undefined)}>
        <Trash2 size={12} aria-hidden /> Always show
      </button>
    </div>
  );
}

/** The small branch button that opens a condition. Shows a dot while the condition is set. */
export function ConditionButton({ label, active, open, onToggle }: { label: string; active: boolean; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="studio-btn studio-icon-btn relative h-6 w-6 shrink-0"
      style={{ color: active || open ? "var(--studio-accent)" : "var(--studio-muted)" }}
      aria-label={label}
      aria-expanded={open}
      title={active ? `${label} (set)` : `${label}: show it only while a condition holds`}
      onClick={onToggle}
    >
      <GitBranch size={12} aria-hidden />
      {active && <span aria-hidden className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[var(--studio-accent)]" />}
    </button>
  );
}
