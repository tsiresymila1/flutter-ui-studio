"use client";

import { GitBranch, Plus, Trash2 } from "lucide-react";
import { useMemo } from "react";
import { COMPARE_OPS, ELSE_MODES, ELSE_MODE_LABEL, VISIBILITY_ELSE_IF_LIMIT, type Condition, type ElseMode, type Operand, type StateVariable, type Visibility } from "@/core/document";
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

const OP_TEXT: Record<(typeof COMPARE_OPS)[number], string> = { eq: "is", ne: "is not", lt: "is below", le: "is at most", gt: "is above", ge: "is at least" };

function operandText(op: Operand, variables: readonly StateVariable[]): string {
  if (op.type === "variable") return variables.find((v) => v.id === op.variableId)?.name ?? "a variable";
  if (op.type === "value") return typeof op.value === "string" ? `"${op.value}"` : String(op.value);
  return op.type === "event" ? "the event value" : "a call result";
}

/** One line a person can read: `loggedIn is true and count is above 2`. */
export function conditionSummary(c: Condition, variables: readonly StateVariable[]): string {
  switch (c.type) {
    case "not":
      return `not (${conditionSummary(c.item, variables)})`;
    case "and":
      return c.items.map((i) => conditionSummary(i, variables)).join(" and ");
    case "or":
      return c.items.map((i) => conditionSummary(i, variables)).join(" or ");
    case "compare":
      return `${operandText(c.left, variables)} ${OP_TEXT[c.op]} ${operandText(c.right, variables)}`;
  }
}

/**
 * The "Visible" row of a widget, a piece of screen chrome or one of its items: `Always`, or `When…` with the condition written out
 * and its builder below, plus the Otherwise choice where a widget can keep its space. Shared by widgets and the chrome.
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
  const name = subject ?? "widget";
  const options = elseModes.map((m) => ({ value: m, label: ELSE_MODE_LABEL[m] }));
  const commit = (next: Visibility | undefined) => {
    if (!next) return onChange(undefined);
    const { elseIf, ...rest } = next;
    const aligned = { ...rest, when: alignCondition(next.when, usable) };
    onChange(elseIf?.length ? { ...aligned, elseIf: elseIf.map((c) => alignCondition(c, usable)) } : aligned);
  };
  const blocked = !value && start === null;
  return (
    <div className="grid gap-1.5" data-testid={`visible-row-${name}`}>
      <div className="grid grid-cols-[84px_1fr] items-center gap-x-2">
        <span className="flex items-center gap-1 text-xs text-[var(--studio-muted)]">
          <GitBranch size={11} aria-hidden /> Visible
        </span>
        <div title={blocked ? NO_VARIABLES : `Show the ${name} always, or only while a condition on your variables holds`}>
          <SimpleSelect
            label={`${name} visible`}
            value={value ? "when" : "always"}
            options={[
              { value: "always", label: "Always" },
              { value: "when", label: value ? `When… (${conditionSummary(value.when, usable)})` : "When…" },
            ]}
            disabled={blocked}
            onValueChange={(v) => {
              if (v === "always") commit(undefined);
              else if (!value && start) commit({ when: start, else: "remove" });
            }}
          />
        </div>
      </div>
      {blocked && <p className="text-[11px] text-[var(--studio-muted)]">{NO_VARIABLES}</p>}
      {value && (
        <div className="grid gap-1.5 rounded border border-[var(--studio-border)] bg-[var(--studio-panel-2)] p-1.5">
          <p className="text-[11px] text-[var(--studio-muted)]" data-testid="visible-summary">
            Shown when {[value.when, ...(value.elseIf ?? [])].map((c) => conditionSummary(c, usable)).join(" or when ")}
          </p>
          <ConditionEditor label={`${name} visible when`} value={value.when} scope={scope} onChange={(when) => commit({ ...value, when })} />
          {(value.elseIf ?? []).map((c, i) => (
            <div key={i} className="grid gap-1 rounded border border-[var(--studio-border)] p-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-[var(--studio-muted)]">Else if {i + 1}</span>
                <button type="button" className="studio-btn studio-icon-btn h-5 w-5" aria-label={`Remove ${name} else if ${i + 1}`} onClick={() => commit({ ...value, elseIf: (value.elseIf ?? []).filter((_, j) => j !== i) })}>
                  <Trash2 size={11} aria-hidden />
                </button>
              </div>
              <ConditionEditor label={`${name} else if ${i + 1}`} value={c} scope={scope} onChange={(next) => commit({ ...value, elseIf: (value.elseIf ?? []).map((x, j) => (j === i ? next : x)) })} />
            </div>
          ))}
          {(value.elseIf?.length ?? 0) < VISIBILITY_ELSE_IF_LIMIT && start && (
            <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={`Add ${name} else if`} onClick={() => commit({ ...value, elseIf: [...(value.elseIf ?? []), start] })}>
              <Plus size={12} aria-hidden /> Add else if
            </button>
          )}
          {options.length > 0 && onElse && (
            <div className="grid grid-cols-[84px_1fr] items-center gap-x-2">
              <span className="text-xs text-[var(--studio-muted)]">Otherwise</span>
              <SimpleSelect label={`${name} otherwise`} value={value.else} options={options} onValueChange={(m) => onElse(m as ElseMode)} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
