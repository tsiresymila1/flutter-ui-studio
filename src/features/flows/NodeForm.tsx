"use client";

import { Plus, Trash2 } from "lucide-react";
import {
  defaultInitial,
  routeParams,
  type Condition,
  type FlowValueType,
  type NodeBody,
  type Operand,
  type StateVariable,
} from "@/core/document";
import { SimpleSelect } from "@/components/ui/select";
import { ConditionEditor, DraftInput, OperandEditor, VALUE_TYPE_OPTIONS, type OperandScope } from "./fields";

export type FlowCtx = {
  variables: StateVariable[];
  screens: { id: string; name: string; route?: string }[];
  functionNames: string[];
  event: FlowValueType | null;
};

export const KIND_LABEL: Record<NodeBody["type"], string> = {
  update: "Update variable",
  call: "Call function",
  if: "Condition (if / else)",
  repeat: "Repeat",
  while: "While",
  navigate: "Navigate to screen",
  back: "Go back",
  snackbar: "Show snackbar",
  wait: "Wait",
  terminate: "Stop the flow",
};

const opText = (op: Operand, ctx: FlowCtx): string => {
  switch (op.type) {
    case "value":
      return typeof op.value === "string" ? `"${op.value}"` : String(op.value);
    case "variable":
      return ctx.variables.find((v) => v.id === op.variableId)?.name ?? "?";
    case "event":
      return "event value";
    case "output":
      return op.name;
  }
};
const SYMBOL = { eq: "=", ne: "≠", lt: "<", le: "≤", gt: ">", ge: "≥" } as const;
function conditionText(c: Condition, ctx: FlowCtx): string {
  if (c.type === "not") return `not (${conditionText(c.item, ctx)})`;
  if (c.type === "and" || c.type === "or") return c.items.map((i) => conditionText(i, ctx)).join(c.type === "and" ? " and " : " or ");
  return `${opText(c.left, ctx)} ${SYMBOL[c.op]} ${opText(c.right, ctx)}`;
}

/** One line shown on the node card. */
export function nodeSummary(body: NodeBody, ctx: FlowCtx): string {
  switch (body.type) {
    case "update": {
      const name = ctx.variables.find((v) => v.id === body.variableId)?.name ?? "?";
      const v = body.value ? opText(body.value, ctx) : "";
      return body.op === "set" ? `${name} = ${v}` : body.op === "increment" ? `${name} + ${v || 1}` : body.op === "decrement" ? `${name} − ${v || 1}` : body.op === "toggle" ? `toggle ${name}` : `reset ${name}`;
    }
    case "call":
      return `${body.name}(${(body.args ?? []).map((a) => opText(a, ctx)).join(", ")})${body.output ? ` → ${body.output.name}` : ""}${body.await ? " · await" : ""}`;
    case "if":
      return conditionText(body.condition, ctx);
    case "repeat":
      return `${opText(body.count, ctx)} times`;
    case "while":
      return `while ${conditionText(body.condition, ctx)}`;
    case "navigate":
      return `${body.mode === "replace" ? "replace → " : "→ "}${ctx.screens.find((s) => s.id === body.screenId)?.name ?? "?"}`;
    case "snackbar":
      return `"${body.message}"`;
    case "wait":
      return `${body.ms} ms`;
    case "back":
      return "previous screen";
    case "terminate":
      return "nothing runs after";
  }
}

const OPS_FOR = (t: FlowValueType | undefined) => [
  { value: "set", label: "Set to" },
  ...(t === "int" || t === "double" ? [{ value: "increment", label: "Increase by" }, { value: "decrement", label: "Decrease by" }] : []),
  ...(t === "bool" ? [{ value: "toggle", label: "Toggle" }] : []),
  { value: "reset", label: "Reset to initial" },
];

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="grid gap-1">
    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">{label}</span>
    {children}
  </div>
);

/** Settings of the selected node. Every control is named; selects are the Radix ones. */
export function NodeForm({ body, ctx, outputs, onChange }: { body: NodeBody; ctx: FlowCtx; outputs: OperandScope["outputs"]; onChange: (next: NodeBody) => void }) {
  const scope: OperandScope = { variables: ctx.variables, outputs, event: ctx.event };
  switch (body.type) {
    case "update": {
      const v = ctx.variables.find((x) => x.id === body.variableId);
      return (
        <div className="grid gap-3">
          <Field label="Variable">
            <SimpleSelect
              label="Variable"
              value={body.variableId}
              options={[...ctx.variables.map((x) => ({ value: x.id, label: x.name })), ...(v ? [] : [{ value: body.variableId, label: "Unavailable variable" }])]}
              onValueChange={(variableId) => {
                const next = ctx.variables.find((x) => x.id === variableId);
                if (next) onChange({ type: "update", variableId, op: "reset" });
              }}
            />
          </Field>
          <Field label="Operation">
            <SimpleSelect
              label="Operation"
              value={body.op}
              options={OPS_FOR(v?.type)}
              onValueChange={(op) => {
                const o = op as typeof body.op;
                onChange({ type: "update", variableId: body.variableId, op: o, ...(o === "set" && v ? { value: { type: "value", value: defaultInitial(v.type) } } : o === "increment" || o === "decrement" ? { value: { type: "value", value: 1 } } : {}) });
              }}
            />
          </Field>
          {body.value && (
            <Field label="Value">
              <OperandEditor label="Value" value={body.value} scope={scope} onChange={(value) => onChange({ ...body, value })} />
            </Field>
          )}
        </div>
      );
    }
    case "call":
      return (
        <div className="grid gap-3">
          <Field label="Function name">
            <DraftInput label="Function name" value={body.name} mono onCommit={(name) => onChange({ ...body, name })} />
            {ctx.functionNames.length > 0 && (
              <SimpleSelect label="Use an existing function" value="" placeholder="Use an existing function…" options={ctx.functionNames.map((n) => ({ value: n, label: n }))} onValueChange={(name) => name && onChange({ ...body, name })} />
            )}
          </Field>
          <Field label="Arguments">
            {(body.args ?? []).map((arg, i) => (
              <div key={i} className="flex items-start gap-1">
                <div className="min-w-0 flex-1">
                  <OperandEditor label={`Argument ${i + 1}`} value={arg} scope={scope} onChange={(next) => onChange({ ...body, args: (body.args ?? []).map((a, j) => (j === i ? next : a)) })} />
                </div>
                <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]" aria-label={`Remove argument ${i + 1}`} onClick={() => onChange({ ...body, args: (body.args ?? []).filter((_, j) => j !== i) })}>
                  <Trash2 size={12} aria-hidden />
                </button>
              </div>
            ))}
            {(body.args ?? []).length < 4 && (
              <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label="Add argument" onClick={() => onChange({ ...body, args: [...(body.args ?? []), { type: "value", value: "" }] })}>
                <Plus size={12} aria-hidden /> Add argument
              </button>
            )}
          </Field>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[var(--studio-accent)]"
              aria-label="Wait for the function to finish"
              checked={body.await === true}
              onChange={(e) => onChange({ ...body, await: e.target.checked ? true : undefined })}
            />
            Wait for it to finish (async). Adds an error port.
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label="Save the result" checked={body.output !== undefined} onChange={(e) => onChange({ ...body, output: e.target.checked ? { name: "result", type: "string" } : undefined })} />
            Save the result as…
          </label>
          {body.output && (
            <div className="flex gap-1">
              <DraftInput label="Result name" value={body.output.name} mono onCommit={(name) => onChange({ ...body, output: { ...(body.output as NonNullable<typeof body.output>), name } })} />
              <div className="w-[96px] shrink-0">
                <SimpleSelect label="Result type" value={body.output.type} options={VALUE_TYPE_OPTIONS} onValueChange={(type) => onChange({ ...body, output: { ...(body.output as NonNullable<typeof body.output>), type: type as FlowValueType } })} />
              </div>
            </div>
          )}
        </div>
      );
    case "if":
      return (
        <Field label="If">
          <ConditionEditor label="Condition" value={body.condition} scope={scope} onChange={(condition) => onChange({ ...body, condition })} />
          <p className="text-[11px] text-[var(--studio-muted)]">✓ runs when true, ✗ when false, “next” runs after either.</p>
        </Field>
      );
    case "while":
      return (
        <Field label="While">
          <ConditionEditor label="Condition" value={body.condition} scope={scope} onChange={(condition) => onChange({ ...body, condition })} />
          <p className="text-[11px] text-[var(--studio-muted)]">“body” repeats while it is true (stops after 1000 turns). “next” runs after the loop.</p>
        </Field>
      );
    case "repeat":
      return (
        <Field label="Repeat how many times?">
          <OperandEditor label="Count" value={body.count} scope={scope} onChange={(count) => onChange({ ...body, count })} />
          <p className="text-[11px] text-[var(--studio-muted)]">“body” runs once per turn (at most 1000). “next” runs after the loop.</p>
        </Field>
      );
    case "navigate": {
      const target = ctx.screens.find((s) => s.id === body.screenId);
      return (
        <div className="grid gap-3">
          <Field label="Screen">
            <SimpleSelect
              label="Screen"
              value={body.screenId}
              options={ctx.screens.map((s) => ({ value: s.id, label: s.name }))}
              onValueChange={(screenId) => {
                const next = ctx.screens.find((s) => s.id === screenId);
                const params = Object.fromEntries(routeParams(next?.route ?? "").map((p) => [p, body.params?.[p] ?? ""]));
                const { params: _old, ...rest } = body;
                void _old;
                onChange({ ...rest, screenId, ...(Object.keys(params).length ? { params } : {}) });
              }}
            />
          </Field>
          <Field label="Mode">
            <SimpleSelect label="Navigation mode" value={body.mode} options={[{ value: "push", label: "Push (keeps back button)" }, { value: "replace", label: "Replace current screen" }]} onValueChange={(mode) => onChange({ ...body, mode: mode === "replace" ? "replace" : "push" })} />
          </Field>
          {routeParams(target?.route ?? "").map((p) => (
            <Field key={p} label={`Route parameter :${p}`}>
              <input className="studio-input h-7" aria-label={`Route parameter ${p}`} placeholder={`value of ${p}`} value={body.params?.[p] ?? ""} onChange={(e) => onChange({ ...body, params: { ...(body.params ?? {}), [p]: e.target.value } })} />
            </Field>
          ))}
        </div>
      );
    }
    case "snackbar":
      return (
        <Field label="Message">
          <input className="studio-input h-7" aria-label="Message" value={body.message} onChange={(e) => onChange({ ...body, message: e.target.value })} placeholder="Message" />
          <p className="text-[11px] text-[var(--studio-muted)]">Use {"{{state.name}}"} to show a variable.</p>
        </Field>
      );
    case "wait":
      return (
        <Field label="Wait (milliseconds)">
          <input type="number" min={1} max={60000} className="studio-input h-7" aria-label="Milliseconds" value={body.ms} onChange={(e) => e.target.value !== "" && onChange({ ...body, ms: Math.min(60000, Math.max(1, Math.round(Number(e.target.value)))) })} />
        </Field>
      );
    case "back":
      return <p className="text-xs text-[var(--studio-muted)]">Returns to the previous screen.</p>;
    case "terminate":
      return <p className="text-xs text-[var(--studio-muted)]">Nothing after this node runs.</p>;
  }
}
