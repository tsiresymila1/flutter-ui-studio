"use client";

import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  FLOW_STEP_LIMIT,
  callCounts,
  defaultInitial,
  functionsOf,
  routeParams,
  type FlowAction,
  type FlowValueType,
  type Step,
  type StateVariable,
} from "@/core/document";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { useVisibleVariables } from "@/features/inspector/variables";
import { ConditionEditor, NativeSelect, OperandEditor, type OperandScope } from "./flow-fields";

type Ctx = {
  variables: StateVariable[];
  screens: { id: string; name: string; route?: string }[];
  functionNames: string[];
  event: FlowValueType | null;
};

const STEP_KINDS: { value: Step["type"]; label: string }[] = [
  { value: "update", label: "Update variable" },
  { value: "call", label: "Call function" },
  { value: "if", label: "Condition (if / else)" },
  { value: "navigate", label: "Navigate to screen" },
  { value: "back", label: "Go back" },
  { value: "snackbar", label: "Show snackbar" },
  { value: "wait", label: "Wait" },
  { value: "terminate", label: "Stop the flow" },
];
const stepLabel = (s: Step) => STEP_KINDS.find((k) => k.value === s.type)?.label ?? s.type;

/** A valid default for a new step, or `null` when it cannot exist yet (no screen / no variable). */
function newStep(kind: Step["type"], c: Ctx, taken: string[]): Step | null {
  switch (kind) {
    case "update": {
      const v = c.variables[0];
      return v ? { type: "update", variableId: v.id, op: "set", value: { type: "value", value: defaultInitial(v.type) } } : null;
    }
    case "call": {
      let name = "myFunction";
      for (let i = 2; taken.includes(name); i += 1) name = `myFunction${i}`;
      return { type: "call", name };
    }
    case "if":
      return { type: "if", condition: { type: "compare", left: { type: "value", value: "" }, op: "eq", right: { type: "value", value: "" } }, then: [] };
    case "navigate": {
      const s = c.screens[0];
      return s ? { type: "navigate", screenId: s.id, mode: "push", ...(routeParams(s.route ?? "").length ? { params: Object.fromEntries(routeParams(s.route ?? "").map((p) => [p, ""])) } : {}) } : null;
    }
    case "back":
      return { type: "back" };
    case "snackbar":
      return { type: "snackbar", message: "Message" };
    case "wait":
      return { type: "wait", ms: 1000 };
    case "terminate":
      return { type: "terminate" };
  }
}

/** Commits on blur or Enter: a half-typed identifier is not valid yet. */
function DraftInput({ label, value, onCommit, mono }: { label: string; value: string; onCommit: (v: string) => void; mono?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const finish = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return (
    <input
      className={`studio-input h-7 min-w-0 flex-1 ${mono ? "font-mono" : ""}`}
      aria-label={label}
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

const OPS_FOR = (t: FlowValueType | undefined) => [
  { value: "set", label: "Set to" },
  ...(t === "int" || t === "double" ? [{ value: "increment", label: "Increase by" }, { value: "decrement", label: "Decrease by" }] : []),
  ...(t === "bool" ? [{ value: "toggle", label: "Toggle" }] : []),
  { value: "reset", label: "Reset to initial" },
];

function StepCard({ label, step, index, count, ctx, scope, taken, onChange, onRemove, onMove }: {
  label: string;
  step: Step;
  index: number;
  count: number;
  ctx: Ctx;
  scope: OperandScope;
  taken: string[];
  onChange: (s: Step) => void;
  onRemove: () => void;
  onMove: (delta: -1 | 1) => void;
}) {
  const body = (() => {
    switch (step.type) {
      case "update": {
        const v = ctx.variables.find((x) => x.id === step.variableId);
        return (
          <div className="grid gap-1">
            <div className="flex gap-1">
              <NativeSelect
                label={`${label} variable`}
                value={step.variableId}
                options={[...ctx.variables.map((x) => ({ value: x.id, label: x.name })), ...(v ? [] : [{ value: step.variableId, label: "Unavailable variable" }])]}
                onChange={(variableId) => {
                  const next = ctx.variables.find((x) => x.id === variableId);
                  if (next) onChange({ type: "update", variableId, op: "set", value: { type: "value", value: defaultInitial(next.type) } });
                }}
                className="min-w-0 flex-1"
              />
              <NativeSelect
                label={`${label} operation`}
                value={step.op}
                options={OPS_FOR(v?.type)}
                onChange={(op) => {
                  const o = op as typeof step.op;
                  onChange({ type: "update", variableId: step.variableId, op: o, ...(o === "set" && v ? { value: { type: "value", value: defaultInitial(v.type) } } : o === "increment" || o === "decrement" ? { value: { type: "value", value: 1 } } : {}) });
                }}
                className="w-[120px] shrink-0"
              />
            </div>
            {step.value && <OperandEditor label={`${label} value`} value={step.value} scope={scope} onChange={(value) => onChange({ ...step, value })} />}
          </div>
        );
      }
      case "call":
        return (
          <div className="grid gap-1.5">
            <div className="flex items-center gap-1">
              <DraftInput label={`${label} function name`} value={step.name} mono onCommit={(name) => onChange({ ...step, name })} />
            </div>
            {ctx.functionNames.length > 0 && (
              <NativeSelect label={`${label} pick function`} value="" options={[{ value: "", label: "Use an existing function…" }, ...ctx.functionNames.map((n) => ({ value: n, label: n }))]} onChange={(name) => name && onChange({ ...step, name })} />
            )}
            {(step.args ?? []).map((arg, i) => (
              <div key={i} className="flex items-start gap-1">
                <div className="min-w-0 flex-1">
                  <OperandEditor label={`${label} argument ${i + 1}`} value={arg} scope={scope} onChange={(next) => onChange({ ...step, args: (step.args ?? []).map((a, j) => (j === i ? next : a)) })} />
                </div>
                <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]" aria-label={`Remove ${label} argument ${i + 1}`} onClick={() => onChange({ ...step, args: (step.args ?? []).filter((_, j) => j !== i) })}>
                  <Trash2 size={12} aria-hidden />
                </button>
              </div>
            ))}
            {(step.args ?? []).length < 4 && (
              <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={`Add ${label} argument`} onClick={() => onChange({ ...step, args: [...(step.args ?? []), { type: "value", value: "" }] })}>
                <Plus size={12} aria-hidden /> Add argument
              </button>
            )}
            <label className="flex items-center gap-2 text-xs text-[var(--studio-muted)]">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--studio-accent)]"
                aria-label={`${label} wait for the result`}
                checked={step.await === true}
                onChange={(e) => {
                  const { onError: _drop, ...rest } = step;
                  void _drop;
                  onChange(e.target.checked ? { ...step, await: true } : { ...rest, await: undefined });
                }}
              />
              Wait for it to finish (async)
            </label>
            <div className="flex items-center gap-2 text-xs text-[var(--studio-muted)]">
              <label className="flex shrink-0 items-center gap-2">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--studio-accent)]"
                  aria-label={`${label} save the result`}
                  checked={step.output !== undefined}
                  onChange={(e) => onChange({ ...step, output: e.target.checked ? { name: "result", type: "string" } : undefined })}
                />
                Save result as
              </label>
              {step.output && (
                <>
                  <DraftInput label={`${label} output name`} value={step.output.name} mono onCommit={(name) => onChange({ ...step, output: { ...step.output!, name } })} />
                  <NativeSelect
                    label={`${label} output type`}
                    value={step.output.type}
                    options={[{ value: "string", label: "text" }, { value: "int", label: "integer" }, { value: "double", label: "decimal" }, { value: "bool", label: "yes/no" }]}
                    onChange={(type) => onChange({ ...step, output: { ...step.output!, type: type as FlowValueType } })}
                    className="w-[84px] shrink-0"
                  />
                </>
              )}
            </div>
            {step.await && (
              <>
                <label className="flex items-center gap-2 text-xs text-[var(--studio-muted)]">
                  <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label={`${label} handle errors`} checked={step.onError !== undefined} onChange={(e) => onChange({ ...step, onError: e.target.checked ? [] : undefined })} />
                  If it fails, run these steps, then stop
                </label>
                {step.onError && (
                  <StepList label={`${label} › on error`} steps={step.onError} ctx={ctx} outputs={scope.outputs} taken={taken} onChange={(onError) => onChange({ ...step, onError })} />
                )}
              </>
            )}
          </div>
        );
      case "if":
        return (
          <div className="grid gap-1.5">
            <ConditionEditor label={`${label} condition`} value={step.condition} scope={scope} onChange={(condition) => onChange({ ...step, condition })} />
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">Then</p>
            <StepList label={`${label} › then`} steps={step.then} ctx={ctx} outputs={scope.outputs} taken={taken} onChange={(then) => onChange({ ...step, then })} />
            {step.else ? (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">Else</p>
                  <button type="button" className="studio-btn studio-btn-border" aria-label={`${label} remove else`} onClick={() => onChange({ type: "if", condition: step.condition, then: step.then })}>
                    Remove else
                  </button>
                </div>
                <StepList label={`${label} › else`} steps={step.else} ctx={ctx} outputs={scope.outputs} taken={taken} onChange={(els) => onChange({ ...step, else: els })} />
              </>
            ) : (
              <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={`${label} add else`} onClick={() => onChange({ ...step, else: [] })}>
                <Plus size={12} aria-hidden /> Add else
              </button>
            )}
          </div>
        );
      case "navigate": {
        const target = ctx.screens.find((s) => s.id === step.screenId);
        return (
          <div className="grid gap-1">
            <div className="flex gap-1">
              <NativeSelect
                label={`${label} screen`}
                value={step.screenId}
                options={ctx.screens.map((s) => ({ value: s.id, label: s.name }))}
                onChange={(screenId) => {
                  const next = ctx.screens.find((s) => s.id === screenId);
                  const params = Object.fromEntries(routeParams(next?.route ?? "").map((p) => [p, step.params?.[p] ?? ""]));
                  const { params: _old, ...rest } = step;
                  void _old;
                  onChange({ ...rest, screenId, ...(Object.keys(params).length ? { params } : {}) });
                }}
                className="min-w-0 flex-1"
              />
              <NativeSelect label={`${label} mode`} value={step.mode} options={[{ value: "push", label: "Push" }, { value: "replace", label: "Replace" }]} onChange={(mode) => onChange({ ...step, mode: mode === "replace" ? "replace" : "push" })} className="w-[84px] shrink-0" />
            </div>
            {routeParams(target?.route ?? "").map((p) => (
              <div key={p} className="grid grid-cols-[56px_1fr] items-center gap-1.5">
                <span className="text-[11px] text-[var(--studio-muted)]">:{p}</span>
                <input className="studio-input h-7" aria-label={`${label} route parameter ${p}`} placeholder={`value of ${p}`} value={step.params?.[p] ?? ""} onChange={(e) => onChange({ ...step, params: { ...(step.params ?? {}), [p]: e.target.value } })} />
              </div>
            ))}
          </div>
        );
      }
      case "snackbar":
        return <input className="studio-input h-7" aria-label={`${label} message`} value={step.message} onChange={(e) => onChange({ ...step, message: e.target.value })} placeholder="Message (use {{state.name}} to show a variable)" />;
      case "wait":
        return (
          <div className="flex items-center gap-1.5 text-xs text-[var(--studio-muted)]">
            <input type="number" min={1} max={60000} className="studio-input h-7 w-24" aria-label={`${label} milliseconds`} value={step.ms} onChange={(e) => e.target.value !== "" && onChange({ ...step, ms: Math.min(60000, Math.max(1, Math.round(Number(e.target.value)))) })} />
            milliseconds
          </div>
        );
      case "back":
        return <p className="text-[11px] text-[var(--studio-muted)]">Returns to the previous screen.</p>;
      case "terminate":
        return <p className="text-[11px] text-[var(--studio-muted)]">Nothing after this step runs.</p>;
    }
  })();

  return (
    <li aria-label={`${label}: ${stepLabel(step)}`} className="grid gap-1.5 rounded-md border border-[var(--studio-border)] bg-[var(--studio-bg)] p-2">
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs font-semibold">
          {index + 1}. {stepLabel(step)}
        </span>
        <span className="flex items-center">
          <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp size={12} aria-hidden />
          </button>
          <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={`Move ${label} down`} disabled={index === count - 1} onClick={() => onMove(1)}>
            <ArrowDown size={12} aria-hidden />
          </button>
          <button type="button" className="studio-btn studio-icon-btn h-6 w-6 text-[var(--studio-muted)]" aria-label={`Delete ${label}`} onClick={onRemove}>
            <Trash2 size={12} aria-hidden />
          </button>
        </span>
      </div>
      {body}
    </li>
  );
}

/** An ordered list of steps with a "+" menu; branches (`then`, `else`, `on error`) are nested lists. */
function StepList({ label, steps, ctx, outputs, taken, onChange, minSteps = 0 }: { label: string; steps: Step[]; ctx: Ctx; outputs: OperandScope["outputs"]; taken: string[]; onChange: (s: Step[]) => void; minSteps?: number }) {
  const known = [...taken, ...steps.flatMap((s) => (s.type === "call" ? [s.name] : []))];
  const replace = (i: number, next: Step) => onChange(steps.map((s, j) => (j === i ? next : s)));
  const move = (i: number, delta: -1 | 1) => {
    const next = [...steps];
    [next[i], next[i + delta]] = [next[i + delta], next[i]];
    onChange(next);
  };
  const visible: OperandScope["outputs"][] = [];
  let acc = outputs;
  for (const s of steps) {
    visible.push(acc);
    if (s.type === "call" && s.output) acc = [...acc.filter((o) => o.name !== s.output?.name), { name: s.output.name, type: s.output.type }];
  }
  return (
    <div className="grid gap-1.5">
      {steps.length > 0 && (
        <ol className="grid gap-1.5">
          {steps.map((step, i) => (
            <StepCard
              key={i}
              label={`${label} step ${i + 1}`}
              step={step}
              index={i}
              count={steps.length}
              ctx={ctx}
              scope={{ variables: ctx.variables, outputs: visible[i], event: ctx.event }}
              taken={known}
              onChange={(s) => replace(i, s)}
              onRemove={() => steps.length > minSteps && onChange(steps.filter((_, j) => j !== i))}
              onMove={(d) => move(i, d)}
            />
          ))}
        </ol>
      )}
      {steps.length < FLOW_STEP_LIMIT && (
        <NativeSelect
          label={`${label} add step`}
          value=""
          options={[{ value: "", label: "+ Add step…" }, ...STEP_KINDS.map((k) => ({ value: k.value, label: k.label }))]}
          onChange={(kind) => {
            const step = kind ? newStep(kind as Step["type"], ctx, known) : null;
            if (step) onChange([...steps, step]);
          }}
        />
      )}
    </div>
  );
}

/**
 * FlutterFlow-style action flow editor: an ordered chain of steps with nested branches. Edits are committed as you go through
 * `onChange` (undoable); a change the document refuses is shown here and not applied.
 */
export function FlowEditorDialog({ flow, event, open, onClose, onChange }: { flow: FlowAction; event: FlowValueType | null; open: boolean; onClose: () => void; onChange: (next: FlowAction) => string | null }) {
  const doc = useEditorStore(selectDoc);
  const variables = useVisibleVariables();
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const functionNames = [...new Set([...functionsOf(doc).map((f) => f.name), ...callCounts(doc).keys()])].sort();
  const ctx: Ctx = { variables, screens: doc.screens.map((s) => ({ id: s.id, name: s.name, route: s.route })), functionNames, event };

  return (
    <dialog
      ref={ref}
      aria-labelledby="flow-title"
      className="m-auto h-[min(720px,92vh)] w-[min(640px,96vw)] rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-0 text-[var(--studio-text)] backdrop:bg-black/60"
      onClose={onClose}
    >
      {open && (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--studio-border)] px-4 py-2.5">
            <div>
              <h2 id="flow-title" className="text-sm font-semibold">
                Action flow
              </h2>
              <p className="text-[11px] text-[var(--studio-muted)]">Steps run in order. Press Preview to run them in real Flutter.</p>
            </div>
            <button type="button" className="studio-btn studio-icon-btn" aria-label="Close action flow" onClick={onClose}>
              <X size={15} aria-hidden />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <StepList
              label="Flow"
              steps={flow.steps}
              ctx={ctx}
              outputs={[]}
              taken={functionNames}
              minSteps={1}
              onChange={(steps) => setError(steps.length === 0 ? "A flow needs at least one step" : onChange({ type: "flow", steps }))}
            />
          </div>
          <div className="flex items-start justify-between gap-3 border-t border-[var(--studio-border)] px-4 py-2.5">
            {error ? (
              <p role="alert" className="text-xs" style={{ color: "var(--studio-danger)" }}>
                Not applied: {error}
              </p>
            ) : (
              <p role="status" className="text-[11px] text-[var(--studio-muted)]">
                Saved as you edit. Undo works step by step.
              </p>
            )}
            <button type="button" className="studio-btn studio-btn-border shrink-0" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
