"use client";

import { Plus, Trash2 } from "lucide-react";
import {
  defaultInitial,
  type ConnectionDefinition,
  routeParams,
  type Condition,
  type FunctionDefinition,
  type FlowValueType,
  type NodeBody,
  type Operand,
  type StateVariable,
  type StateVariableType,
} from "@/core/document";
import { HAPTIC_KINDS, HTTP_METHODS, STORAGE_OPS, SUPABASE_AUTH_OPS, SUPABASE_FILTER_LIMIT, SUPABASE_TABLE_OPS, type SupabaseAuthOp, type SupabaseTableOp } from "@/core/document";
import { SuggestInput } from "@/features/inspector/suggest";
import { SimpleSelect } from "@/components/ui/select";
import { ConditionEditor, DraftInput, OperandEditor, VALUE_TYPE_OPTIONS, type OperandScope } from "./fields";

export type FlowCtx = {
  connections: ConnectionDefinition[];
  variables: StateVariable[];
  screens: { id: string; name: string; route?: string }[];
  functionNames: string[];
  /** Functions with a declared signature, by name. */
  declared: Record<string, FunctionDefinition>;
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
  dialog: "Show dialog",
  sheet: "Show bottom sheet",
  http: "HTTP request",
  endpoint: "Call endpoint",
  supabaseAuth: "Supabase: account",
  supabaseTable: "Supabase: table",
  storage: "Local storage",
  openUrl: "Open URL",
  copy: "Copy to clipboard",
  share: "Share",
  haptic: "Haptic feedback",
  parseJson: "Parse JSON",
  jsonGet: "Get from JSON",
  validateForm: "Validate form",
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
    case "dialog":
      return `"${body.title}"`;
    case "sheet":
      return `"${body.title ?? body.message}"`;
    case "http":
      return `${body.method} ${opText(body.url, ctx)}${body.output ? ` → ${body.output.name}` : ""}`;
    case "endpoint": {
      const c = ctx.connections.find((x) => x.id === body.connectionId);
      return `${c?.name ?? "?"}.${c?.endpoints.find((e) => e.id === body.endpointId)?.name ?? "?"}${body.output ? ` → ${body.output.name}` : ""}`;
    }
    case "supabaseAuth":
      return body.op === "signOut" ? "sign out" : `${body.op === "signUp" ? "sign up" : "sign in"} ${body.email ? opText(body.email, ctx) : ""}`.trim();
    case "supabaseTable": {
      const filters = body.filters.map((f) => `${f.column} = ${opText(f.value, ctx)}`).join(", ");
      return `${body.op} ${body.table || "?"}${filters ? ` where ${filters}` : ""}${body.op === "select" ? ` → ${ctx.variables.find((v) => v.id === body.variableId)?.name ?? "?"}` : ""}`;
    }
    case "storage": {
      const target = body.op === "load" ? ` → ${ctx.variables.find((v) => v.id === body.variableId)?.name ?? "?"}` : body.op === "save" && body.value ? ` = ${opText(body.value, ctx)}` : "";
      return `${body.op} "${body.key}"${target}`;
    }
    case "openUrl":
      return opText(body.url, ctx);
    case "copy":
    case "share":
      return opText(body.text, ctx);
    case "haptic":
      return body.feedback;
    case "validateForm":
      return "check the fields";
    case "parseJson":
      return `${opText(body.source, ctx)} → ${ctx.variables.find((v) => v.id === body.variableId)?.name ?? "?"}`;
    case "jsonGet":
      return `${ctx.variables.find((v) => v.id === body.variableId)?.name ?? "?"}${body.path ? `.${body.path}` : ""} → ${ctx.variables.find((v) => v.id === body.into)?.name ?? "?"}`;
  }
}

const OPS_FOR = (t: StateVariableType | undefined) => [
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

/** `body` with an optional text field set, or removed when the text is empty. */
function withOptional<T extends NodeBody, K extends string>(body: T, key: K, text: string): T {
  const { [key]: _old, ...rest } = body as T & Record<K, unknown>;
  void _old;
  return (text === "" ? rest : { ...rest, [key]: text }) as unknown as T;
}
/** A GET request has no body: switching to it drops the body settings. */
const withoutBody = (b: Extract<NodeBody, { type: "http" }>): NodeBody => {
  if (b.method !== "GET") return b;
  const { body: _b, json: _j, ...rest } = b;
  void _b;
  void _j;
  return rest;
};

/** Settings of the selected node. Every control is named; selects are the Radix ones. */
export function NodeForm({ body, ctx, outputs, onChange }: { body: NodeBody; ctx: FlowCtx; outputs: OperandScope["outputs"]; onChange: (next: NodeBody) => void }) {
  const scope: OperandScope = { variables: ctx.variables.filter((v) => v.type !== "json"), outputs, event: ctx.event };
  switch (body.type) {
    case "update": {
      const v = ctx.variables.find((x) => x.id === body.variableId);
      return (
        <div className="grid gap-3">
          <Field label="Variable">
            <SimpleSelect
              label="Variable"
              value={body.variableId}
              options={[...ctx.variables.filter((x) => x.type !== "json").map((x) => ({ value: x.id, label: x.name })), ...(v ? [] : [{ value: body.variableId, label: "Unavailable variable" }])]}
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
              <SimpleSelect label="Use an existing function" value="" placeholder="Use an existing function…" options={ctx.functionNames.map((n) => ({ value: n, label: n }))} onValueChange={(name) => name && onChange(pickFunction(body, name, ctx.declared[name]))} />
            )}
            {ctx.declared[body.name] && (
              <p className="font-mono text-[11px] text-[var(--studio-muted)]">
                ({ctx.declared[body.name].params?.map((q) => `${q.type} ${q.name}`).join(", ")}){ctx.declared[body.name].returns && ctx.declared[body.name].returns !== "void" ? ` → ${ctx.declared[body.name].returns}` : ""}
              </p>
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
          <SuggestInput className="studio-input h-7" aria-label="Message" value={body.message} onValueChange={(message) => onChange({ ...body, message })} placeholder="Message (# for values)" />
          <p className="text-[11px] text-[var(--studio-muted)]">Type # to insert a variable or a result: {"{{state.name}}"}, {"{{out.response}}"}.</p>
        </Field>
      );
    case "wait":
      return (
        <Field label="Wait (milliseconds)">
          <input type="number" min={1} max={60000} className="studio-input h-7" aria-label="Milliseconds" value={body.ms} onChange={(e) => e.target.value !== "" && onChange({ ...body, ms: Math.min(60000, Math.max(1, Math.round(Number(e.target.value)))) })} />
        </Field>
      );
    case "dialog":
      return (
        <div className="grid gap-3">
          <Field label="Title">
            <SuggestInput className="studio-input h-7" aria-label="Dialog title" maxLength={120} value={body.title} onValueChange={(title) => onChange({ ...body, title })} />
          </Field>
          <Field label="Message">
            <SuggestInput multiline className="studio-input min-h-[56px] py-1" aria-label="Dialog message" maxLength={500} value={body.message ?? ""} onValueChange={(v) => onChange(withOptional(body, "message", v))} />
          </Field>
          <Field label="Confirm button">
            <input className="studio-input h-7" aria-label="Confirm button label" maxLength={30} placeholder="OK" value={body.confirmLabel ?? ""} onChange={(e) => onChange(withOptional(body, "confirmLabel", e.target.value))} />
          </Field>
          <Field label="Cancel button">
            <input className="studio-input h-7" aria-label="Cancel button label" maxLength={30} placeholder="No cancel button" value={body.cancelLabel ?? ""} onChange={(e) => onChange(withOptional(body, "cancelLabel", e.target.value))} />
          </Field>
          <p className="text-[11px] text-[var(--studio-muted)]">“✓ confirmed” runs when the user confirms, “✗ cancelled” on cancel or dismiss, “next” after either. Use {"{{state.name}}"} to show a variable.</p>
        </div>
      );
    case "sheet":
      return (
        <div className="grid gap-3">
          <Field label="Title">
            <SuggestInput className="studio-input h-7" aria-label="Sheet title" maxLength={120} placeholder="No title" value={body.title ?? ""} onValueChange={(v) => onChange(withOptional(body, "title", v))} />
          </Field>
          <Field label="Message">
            <SuggestInput multiline className="studio-input min-h-[56px] py-1" aria-label="Sheet message" maxLength={500} value={body.message} onValueChange={(message) => onChange({ ...body, message })} />
          </Field>
          <p className="text-[11px] text-[var(--studio-muted)]">Slides up from the bottom. The flow continues once the sheet is closed.</p>
        </div>
      );
    case "http":
      return (
        <div className="grid gap-3">
          <Field label="Method">
            <SimpleSelect label="HTTP method" value={body.method} options={HTTP_METHODS.map((m) => ({ value: m, label: m }))} onValueChange={(method) => onChange(withoutBody({ ...body, method: method as typeof body.method }))} />
          </Field>
          <Field label="URL">
            <OperandEditor label="URL" value={body.url} scope={scope} onChange={(url) => onChange({ ...body, url })} />
          </Field>
          {body.method !== "GET" && (
            <>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label="Send a body" checked={body.body !== undefined} onChange={(e) => onChange(e.target.checked ? { ...body, body: { type: "value", value: "" } } : (({ body: _b, ...rest }) => (void _b, rest))(body))} />
                Send a body
              </label>
              {body.body && (
                <Field label="Body">
                  <OperandEditor label="Body" value={body.body} scope={scope} onChange={(next) => onChange({ ...body, body: next })} />
                </Field>
              )}
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label="JSON content type" checked={body.json === true} onChange={(e) => onChange({ ...body, json: e.target.checked ? true : undefined })} />
                Send as JSON (Content-Type: application/json)
              </label>
            </>
          )}
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label="Save the response" checked={body.output !== undefined} onChange={(e) => onChange(e.target.checked ? { ...body, output: { name: "response" } } : (({ output: _o, ...rest }) => (void _o, rest))(body))} />
            Save the response text as…
          </label>
          {body.output && <DraftInput label="Response name" value={body.output.name} mono onCommit={(name) => onChange({ ...body, output: { name } })} />}
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label="Save the status code" checked={body.status !== undefined} onChange={(e) => onChange(e.target.checked ? { ...body, status: { name: "statusCode" } } : (({ status: _s, ...rest }) => (void _s, rest))(body))} />
            Save the status code as…
          </label>
          {body.status && <DraftInput label="Status code name" value={body.status.name} mono onCommit={(name) => onChange({ ...body, status: { name } })} />}
          <p className="text-[11px] text-[var(--studio-muted)]">Needs the <code>http</code> package (added to pubspec.yaml). Times out after 30 s. “error” runs on a network error or timeout.</p>
        </div>
      );
    case "endpoint": {
      const connection = ctx.connections.find((c) => c.id === body.connectionId);
      const endpoint = connection?.endpoints.find((e) => e.id === body.endpointId);
      const pick = (connectionId: string, endpointId: string): NodeBody => {
        const e = ctx.connections.find((c) => c.id === connectionId)?.endpoints.find((x) => x.id === endpointId);
        const { output, status } = body;
        return { type: "endpoint", connectionId, endpointId, args: Object.fromEntries((e?.inputs ?? []).map((i) => [i.name, body.args[i.name] ?? ({ type: "value", value: i.type === "number" ? 0 : i.type === "bool" ? false : "" } as const)])), ...(output ? { output } : {}), ...(status ? { status } : {}) };
      };
      return (
        <div className="grid gap-3">
          <Field label="Connection">
            <SimpleSelect label="Connection" value={connection?.id} placeholder="Choose a connection…" options={ctx.connections.filter((c) => c.endpoints.length > 0).map((c) => ({ value: c.id, label: c.name }))} onValueChange={(id) => onChange(pick(id, ctx.connections.find((c) => c.id === id)?.endpoints[0]?.id ?? ""))} />
          </Field>
          {connection && (
            <Field label="Endpoint">
              <SimpleSelect label="Endpoint" value={endpoint?.id} placeholder="Choose an endpoint…" options={connection.endpoints.map((e) => ({ value: e.id, label: `${e.method} ${e.path} · ${e.name}` }))} onValueChange={(id) => onChange(pick(connection.id, id))} />
            </Field>
          )}
          {endpoint?.inputs.map((input) => (
            <Field key={input.name} label={`${input.name} (${input.type === "bool" ? "yes/no" : input.type})`}>
              <OperandEditor label={`Input ${input.name}`} value={body.args[input.name] ?? { type: "value", value: "" }} scope={scope} onChange={(next) => onChange({ ...body, args: { ...body.args, [input.name]: next } })} />
            </Field>
          ))}
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label="Save the response" checked={body.output !== undefined} onChange={(e) => onChange(e.target.checked ? { ...body, output: { name: "response" } } : (({ output: _o, ...rest }) => (void _o, rest))(body))} />
            Save the response text as…
          </label>
          {body.output && <DraftInput label="Response name" value={body.output.name} mono onCommit={(name) => onChange({ ...body, output: { name } })} />}
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label="Save the status code" checked={body.status !== undefined} onChange={(e) => onChange(e.target.checked ? { ...body, status: { name: "statusCode" } } : (({ status: _s, ...rest }) => (void _s, rest))(body))} />
            Save the status code as…
          </label>
          {body.status && <DraftInput label="Status code name" value={body.status.name} mono onCommit={(name) => onChange({ ...body, status: { name } })} />}
          <p className="text-[11px] text-[var(--studio-muted)]">Connections and endpoints are defined in the Logic tab. Times out after 30 s. “error” runs on a network error or timeout.</p>
        </div>
      );
    }
    case "supabaseAuth": {
      const labels: Record<SupabaseAuthOp, string> = { signUp: "Sign up", signIn: "Sign in", signOut: "Sign out" };
      const change = (op: SupabaseAuthOp): NodeBody =>
        op === "signOut" ? { type: "supabaseAuth", op } : { type: "supabaseAuth", op, email: body.email ?? { type: "value", value: "" }, password: body.password ?? { type: "value", value: "" } };
      return (
        <div className="grid gap-3">
          <Field label="Action">
            <SimpleSelect label="Account action" value={body.op} options={SUPABASE_AUTH_OPS.map((o) => ({ value: o, label: labels[o] }))} onValueChange={(op) => onChange(change(op as SupabaseAuthOp))} />
          </Field>
          {body.op !== "signOut" && (
            <>
              <Field label="Email">
                <OperandEditor label="Email" value={body.email ?? { type: "value", value: "" }} scope={scope} onChange={(email) => onChange({ ...body, email })} />
              </Field>
              <Field label="Password">
                <OperandEditor label="Password" value={body.password ?? { type: "value", value: "" }} scope={scope} onChange={(password) => onChange({ ...body, password })} />
              </Field>
            </>
          )}
          <p className="text-[11px] text-[var(--studio-muted)]">Supabase Auth with email and password. Needs a Supabase connection (Logic tab). “error” runs when it fails (wrong password, no network).</p>
        </div>
      );
    }
    case "supabaseTable": {
      const labels: Record<SupabaseTableOp, string> = { select: "Select rows", insert: "Insert", update: "Update", delete: "Delete" };
      const jsonVars = ctx.variables.filter((v) => v.type === "json");
      const change = (op: SupabaseTableOp): NodeBody => {
        const { data: _d, variableId: _v, ...rest } = body;
        void _d;
        void _v;
        const filters = op === "insert" ? [] : body.filters;
        if (op === "select") return { ...rest, op, filters, ...(jsonVars[0] ? { variableId: body.variableId ?? jsonVars[0].id } : {}) };
        if (op === "delete") return { ...rest, op, filters };
        return { ...rest, op, filters, data: body.data ?? { type: "value", value: "{}" } };
      };
      return (
        <div className="grid gap-3">
          <Field label="Operation">
            <SimpleSelect label="Table operation" value={body.op} options={SUPABASE_TABLE_OPS.map((o) => ({ value: o, label: labels[o] }))} onValueChange={(op) => onChange(change(op as SupabaseTableOp))} />
          </Field>
          <Field label="Table">
            <DraftInput label="Table name" value={body.table} mono placeholder="todos" onCommit={(table) => onChange({ ...body, table })} />
          </Field>
          {body.op !== "insert" && (
            <Field label={body.op === "select" ? "Only rows where (optional)" : "Rows where"}>
              {body.filters.map((f, i) => (
                <div key={i} className="grid gap-1 rounded border border-[var(--studio-border)] p-1.5">
                  <div className="flex items-center gap-1">
                    <DraftInput label={`Filter column ${i + 1}`} value={f.column} mono placeholder="column" onCommit={(column) => onChange({ ...body, filters: body.filters.map((x, j) => (j === i ? { ...x, column } : x)) })} />
                    <span className="text-xs text-[var(--studio-muted)]" aria-hidden>
                      =
                    </span>
                    <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]" aria-label={`Remove filter ${i + 1}`} onClick={() => onChange({ ...body, filters: body.filters.filter((_, j) => j !== i) })}>
                      <Trash2 size={12} aria-hidden />
                    </button>
                  </div>
                  <OperandEditor label={`Filter value ${i + 1}`} value={f.value} scope={scope} onChange={(value) => onChange({ ...body, filters: body.filters.map((x, j) => (j === i ? { ...x, value } : x)) })} />
                </div>
              ))}
              {body.filters.length < SUPABASE_FILTER_LIMIT && (
                <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label="Add filter" onClick={() => onChange({ ...body, filters: [...body.filters, { column: "id", value: { type: "value", value: "" } }] })}>
                  <Plus size={12} aria-hidden /> Add filter
                </button>
              )}
            </Field>
          )}
          {(body.op === "insert" || body.op === "update") && (
            <Field label="Data (JSON text)">
              <OperandEditor label="Data" value={body.data ?? { type: "value", value: "{}" }} scope={scope} onChange={(data) => onChange({ ...body, data })} />
            </Field>
          )}
          {body.op === "select" && (
            <Field label="Put the rows in JSON variable">
              <SimpleSelect label="JSON variable for the rows" value={body.variableId} placeholder="Choose a JSON variable…" options={jsonVars.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(variableId) => onChange({ ...body, variableId })} />
            </Field>
          )}
          <p className="text-[11px] text-[var(--studio-muted)]">
            Filters match with “=” and all must match; update and delete need one. Rows come back as a JSON list: read them with Get from JSON or a list. “error” runs when the call fails or the data is not valid JSON.
          </p>
        </div>
      );
    }
    case "storage":
      return (
        <div className="grid gap-3">
          <Field label="Action">
            <SimpleSelect
              label="Storage action"
              value={body.op}
              options={STORAGE_OPS.map((o) => ({ value: o, label: o === "save" ? "Save a value" : o === "load" ? "Load into a variable" : "Remove a key" }))}
              onValueChange={(op) => {
                const base = { type: "storage" as const, op: op as typeof body.op, key: body.key };
                onChange(op === "save" ? { ...base, value: { type: "value", value: "" } } : op === "load" && ctx.variables[0] ? { ...base, variableId: ctx.variables[0].id } : base);
              }}
            />
          </Field>
          <Field label="Store in">
            <SimpleSelect label="Storage backend" value={body.secure ? "secure" : "plain"} options={[{ value: "secure", label: "Secure storage (encrypted)" }, { value: "plain", label: "Plain preferences" }]} onValueChange={(v) => onChange(v === "secure" ? { ...body, secure: true } : (({ secure: _s, ...rest }) => (void _s, rest))(body))} />
          </Field>
          <Field label="Key">
            <DraftInput label="Storage key" value={body.key} mono onCommit={(key) => onChange({ ...body, key })} />
          </Field>
          {body.op === "save" && body.value && (
            <Field label="Value">
              <OperandEditor label="Stored value" value={body.value} scope={scope} onChange={(value) => onChange({ ...body, value })} />
            </Field>
          )}
          {body.op === "load" && (
            <Field label="Into variable">
              <SimpleSelect label="Target variable" value={body.variableId ?? ""} placeholder="Choose a variable" options={ctx.variables.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(variableId) => onChange({ ...body, variableId })} />
              <p className="text-[11px] text-[var(--studio-muted)]">Keeps the variable as it is when the key was never saved.</p>
            </Field>
          )}
          <p className="text-[11px] text-[var(--studio-muted)]">Persists on the device with {body.secure ? <code>flutter_secure_storage</code> : <code>shared_preferences</code>} (added to pubspec.yaml). {body.secure ? "Values are stored as text. Use it for tokens and anything private." : ""}</p>
        </div>
      );
    case "openUrl":
      return (
        <Field label="URL">
          <OperandEditor label="URL" value={body.url} scope={scope} onChange={(url) => onChange({ ...body, url })} />
          <p className="text-[11px] text-[var(--studio-muted)]">Opens in the browser (<code>url_launcher</code>). Android 11+ and iOS need the scheme declared in the platform manifests.</p>
        </Field>
      );
    case "copy":
    case "share":
      return (
        <Field label={body.type === "copy" ? "Text to copy" : "Text to share"}>
          <OperandEditor label="Text" value={body.text} scope={scope} onChange={(text) => onChange({ ...body, text })} />
          <p className="text-[11px] text-[var(--studio-muted)]">{body.type === "copy" ? "Puts the text on the clipboard." : "Opens the system share sheet (share_plus)."}</p>
        </Field>
      );
    case "validateForm":
      return <p className="text-xs text-[var(--studio-muted)]">Checks the validation rules of every text field on this screen (set them on the field: Validation). “✓ valid” runs when all pass, “✗ invalid” otherwise; fields show their error message.</p>;
    case "parseJson": {
      const jsonVars = ctx.variables.filter((v) => v.type === "json");
      return (
        <div className="grid gap-3">
          <Field label="Text to decode">
            <OperandEditor label="JSON text" value={body.source} scope={scope} onChange={(source) => onChange({ ...body, source })} />
          </Field>
          <Field label="Store in JSON variable">
            <SimpleSelect label="JSON variable" value={body.variableId} options={jsonVars.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(variableId) => onChange({ ...body, variableId })} />
          </Field>
          <p className="text-[11px] text-[var(--studio-muted)]">Usually the response of an HTTP request. Text that is not valid JSON takes the “error” port.</p>
        </div>
      );
    }
    case "jsonGet": {
      const jsonVars = ctx.variables.filter((v) => v.type === "json");
      const targets = ctx.variables.filter((v) => v.type !== "json");
      return (
        <div className="grid gap-3">
          <Field label="From JSON variable">
            <SimpleSelect label="Source JSON variable" value={body.variableId} options={jsonVars.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(variableId) => onChange({ ...body, variableId })} />
          </Field>
          <Field label="Path">
            <DraftInput label="JSON path" value={body.path} mono placeholder="data.user.name or items[0].id" onCommit={(path) => onChange({ ...body, path })} />
          </Field>
          <Field label="Put it in">
            <SimpleSelect label="Target variable" value={body.into} options={targets.map((v) => ({ value: v.id, label: `${v.name} (${v.type})` }))} onValueChange={(into) => onChange({ ...body, into })} />
          </Field>
          <p className="text-[11px] text-[var(--studio-muted)]">The value is converted to the variable&rsquo;s type. If the path leads nowhere, the variable keeps its value.</p>
        </div>
      );
    }
    case "haptic":
      return (
        <Field label="Feedback">
          <SimpleSelect label="Haptic feedback" value={body.feedback} options={HAPTIC_KINDS.map((k) => ({ value: k, label: k === "selection" ? "Selection click" : k === "vibrate" ? "Vibrate" : `${k[0].toUpperCase()}${k.slice(1)} impact` }))} onValueChange={(feedback) => onChange({ ...body, feedback: feedback as typeof body.feedback })} />
        </Field>
      );
    case "back":
      return <p className="text-xs text-[var(--studio-muted)]">Returns to the previous screen.</p>;
    case "terminate":
      return <p className="text-xs text-[var(--studio-muted)]">Nothing after this node runs.</p>;
  }
}

/** Picks an existing function; one with declared parameters gets an empty argument of each type, ready to fill. */
function pickFunction(body: Extract<NodeBody, { type: "call" }>, name: string, def: FunctionDefinition | undefined): NodeBody {
  const args = def?.params?.map((p): Operand => ({ type: "value", value: p.type === "bool" ? false : p.type === "string" ? "" : 0 }));
  return { ...body, name, ...(args ? { args } : {}) };
}
