"use client";

import { ArrowDown, ArrowUp, GitBranch, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import {
  ELSE_MODES,
  ELSE_MODE_LABEL,
  PROP_RULE_LIMIT,
  canKeepSpace,
  canHaveRules,
  visibilityNodeError,
  type Condition,
  type ElseMode,
  type PropertyDescriptor,
  type StateVariable,
  type ThemeDefinition,
  type WidgetNode,
} from "@/core/document";
import { addPropRule, movePropRule, removePropRule, setNodeVisibility, setVisibilityElse, updatePropRule } from "@/core/commands";
import { SimpleSelect } from "@/components/ui/select";
import { runInline } from "@/features/editor/actions";
import { ConditionEditor, type OperandScope } from "@/features/flows/fields";
import { ControlField } from "./control-field";
import { FieldError, useFieldId } from "./controls";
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
function useConditionScope(): { scope: OperandScope; usable: StateVariable[] } {
  const visible = useVisibleVariables();
  return useMemo(() => {
    const usable = visible.filter((v) => v.type !== "json");
    return { scope: { variables: usable, outputs: [], event: null }, usable };
  }, [visible]);
}

const NO_VARIABLES = "Add a variable in the State tab first: conditions compare variables.";

/** "Visibility": show the widget only while a condition holds; otherwise remove it or keep its space. */
export function VisibilitySection({ node }: { node: WidgetNode }) {
  const { scope, usable } = useConditionScope();
  const [error, setError] = useState<string | null>(null);
  if (visibilityNodeError(node)) return null;
  const vis = node.visibleWhen;
  const start = defaultCondition(usable);
  const elseOptions = ELSE_MODES.filter((m) => m === "remove" || canKeepSpace(node)).map((m) => ({ value: m, label: ELSE_MODE_LABEL[m] }));
  const commit = (next: Parameters<typeof setNodeVisibility>[2]) => setError(runInline((d) => setNodeVisibility(d, node.id, next ? { ...next, when: alignCondition(next.when, usable) } : next)));

  return (
    <section aria-label="Visibility" className="border-b border-[var(--studio-border)] py-2">
      <h3 className="studio-section-title mb-1 flex items-center gap-1">
        <GitBranch size={11} aria-hidden /> Visibility
      </h3>
      {!vis ? (
        <button
          type="button"
          className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]"
          aria-label="Show only when a condition holds"
          disabled={start === null}
          title={start === null ? NO_VARIABLES : "Show this widget only while a condition on your variables holds"}
          onClick={() => start && commit({ when: start, else: "remove" })}
        >
          <Plus size={12} aria-hidden /> Show only when…
        </button>
      ) : (
        <div className="grid gap-1.5">
          <p className="text-[11px] text-[var(--studio-muted)]">Shown only when:</p>
          <ConditionEditor label="Visible when" value={vis.when} scope={scope} onChange={(when) => commit({ ...vis, when })} />
          <div className="grid grid-cols-[84px_1fr] items-center gap-x-2">
            <span className="text-xs text-[var(--studio-muted)]">Otherwise</span>
            <SimpleSelect label="Otherwise" value={vis.else} options={elseOptions} onValueChange={(m) => setError(runInline((d) => setVisibilityElse(d, node.id, m as ElseMode)))} />
          </div>
          <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label="Always show this widget" onClick={() => commit(undefined)}>
            <Trash2 size={12} aria-hidden /> Always show
          </button>
        </div>
      )}
      <FieldError id="visibility-err" message={error} />
    </section>
  );
}

/** The small `when…` button next to a property: opens its rules. Shows how many rules the property has. */
export function RulesButton({ node, descriptor, open, onToggle }: { node: WidgetNode; descriptor: PropertyDescriptor; open: boolean; onToggle: () => void }) {
  const count = node.propRules?.[descriptor.path]?.length ?? 0;
  const label = `Conditional values for ${descriptor.label}`;
  return (
    <button
      type="button"
      className="studio-btn studio-icon-btn relative h-6 w-6 shrink-0"
      style={{ color: count > 0 || open ? "var(--studio-accent)" : "var(--studio-muted)" }}
      aria-label={label}
      aria-expanded={open}
      title={count > 0 ? `${label} (${count} rule${count === 1 ? "" : "s"})` : `${label}: change it while a condition holds`}
      onClick={onToggle}
    >
      <GitBranch size={12} aria-hidden />
      {count > 0 && <span aria-hidden className="absolute -right-0.5 -top-0.5 grid h-3 min-w-3 place-items-center rounded-full bg-[var(--studio-accent)] px-0.5 text-[8px] leading-none text-white">{count}</span>}
    </button>
  );
}

export const showsRulesButton = (node: WidgetNode, descriptor: PropertyDescriptor): boolean => canHaveRules(node, descriptor.path);

/** The rules of one property: `when <condition> → value`, top to bottom, the first match wins; the property's own value is the default. */
export function PropRulesEditor({ node, descriptor, current, theme }: { node: WidgetNode; descriptor: PropertyDescriptor; current: unknown; theme: ThemeDefinition }) {
  const { scope, usable } = useConditionScope();
  const [error, setError] = useState<string | null>(null);
  const baseId = useFieldId();
  const rules = node.propRules?.[descriptor.path] ?? [];
  const start = defaultCondition(usable);
  const seed = current !== undefined ? current : descriptor.initial;
  const run = (command: Parameters<typeof runInline>[0]) => setError(runInline(command));

  return (
    <div className="col-span-2 grid gap-1.5 rounded border border-[var(--studio-border)] bg-[var(--studio-panel-2)] p-1.5" role="group" aria-label={`${descriptor.label} rules`}>
      {current === undefined && <p className="text-[11px] text-[var(--studio-muted)]">Set {descriptor.label.toLowerCase()} first: rules replace its value.</p>}
      {rules.map((rule, i) => (
        <div key={i} className="grid gap-1.5 rounded border border-[var(--studio-border)] bg-[var(--studio-panel)] p-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium">Rule {i + 1}</span>
            <span className="flex items-center">
              <RuleIcon label={`Move rule ${i + 1} up`} icon={ArrowUp} disabled={i === 0} onClick={() => run((d) => movePropRule(d, node.id, descriptor.path, i, -1))} />
              <RuleIcon label={`Move rule ${i + 1} down`} icon={ArrowDown} disabled={i === rules.length - 1} onClick={() => run((d) => movePropRule(d, node.id, descriptor.path, i, 1))} />
              <RuleIcon label={`Remove rule ${i + 1}`} icon={Trash2} onClick={() => run((d) => removePropRule(d, node.id, descriptor.path, i))} />
            </span>
          </div>
          <ConditionEditor label={`Rule ${i + 1} when`} value={rule.when} scope={scope} onChange={(when) => run((d) => updatePropRule(d, node.id, descriptor.path, i, { when: alignCondition(when, usable) }))} />
          <div className="grid grid-cols-[40px_1fr] items-start gap-x-2">
            <span className="pt-1.5 text-xs text-[var(--studio-muted)]">then</span>
            <div className="min-w-0">
              <ControlField id={`${baseId}-${i}`} label={`${descriptor.label} rule ${i + 1} value`} control={descriptor.control} value={rule.value} theme={theme} onCommit={(value) => runInline((d) => updatePropRule(d, node.id, descriptor.path, i, { value }))} />
            </div>
          </div>
        </div>
      ))}
      <p className="text-[11px] text-[var(--studio-muted)]">{rules.length === 0 ? "No rules: the value above is always used." : "Otherwise the value above is used. The first matching rule wins."}</p>
      <button
        type="button"
        className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]"
        aria-label={`Add rule for ${descriptor.label}`}
        disabled={start === null || seed === undefined || rules.length >= PROP_RULE_LIMIT}
        title={start === null ? NO_VARIABLES : seed === undefined ? `Set ${descriptor.label.toLowerCase()} first` : undefined}
        onClick={() => start && run((d) => addPropRule(d, node.id, descriptor.path, { when: start, value: structuredClone(seed) }))}
      >
        <Plus size={12} aria-hidden /> Add rule
      </button>
      <FieldError id={`${baseId}-err`} message={error} />
    </div>
  );
}

function RuleIcon({ label, icon: Icon, onClick, disabled }: { label: string; icon: typeof ArrowUp; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <Icon size={12} aria-hidden />
    </button>
  );
}
