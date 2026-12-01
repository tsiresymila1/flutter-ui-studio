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
import {
  FLOW_REPEAT_MAX, SET_MANY_LIMIT, HAPTIC_KINDS, HTTP_METHODS, STORAGE_OPS,
  SUPABASE_AUTH_OPS, SUPABASE_FILTER_LIMIT, SUPABASE_FILTER_OPS, SUPABASE_OAUTH_PROVIDERS, SUPABASE_ORDER_LIMIT, SUPABASE_ROW_LIMIT, SUPABASE_STORAGE_OPS, SUPABASE_STREAM_FILTER_OPS, SUPABASE_TABLE_OPS,
  type SupabaseAuthOp, type SupabaseFilter, type SupabaseFilterOp, type SupabaseOAuthProvider, type SupabaseOrder, type SupabaseTableOp,
} from "@/core/document";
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
  /** Names of the live streams in the project, offered when choosing one to stop. */
  streamKeys: string[];
  event: FlowValueType | null;
};

export const KIND_LABEL: Record<NodeBody["type"], string> = {
  update: "Update variable",
  setMany: "Update several variables",
  call: "Call function",
  if: "Condition (if / else)",
  elseIf: "Else if",
  forEach: "For each item",
  repeat: "Repeat",
  while: "While",
  navigate: "Navigate to screen",
  back: "Go back",
  snackbar: "Show snackbar",
  wait: "Wait",
  log: "Print to console",
  setAsync: "Set async state",
  streamListen: "Listen to stream",
  streamStop: "Stop stream",
  cacheSet: "Cache a value",
  cacheGet: "Read cached value",
  terminate: "Stop the flow",
  dialog: "Show dialog",
  sheet: "Show bottom sheet",
  http: "HTTP request",
  endpoint: "Call endpoint",
  analytics: "Analytics event",
  adMob: "AdMob ad",
  iap: "In-app purchase",
  fcm: "Push notification",
  fileStorage: "File storage",
  localNotification: "Local notification",
  permission: "Check permission",
  imagePicker: "Pick image",
  firebaseAuth: "Firebase auth",
  firestore: "Firestore",
  supabaseAuth: "Supabase: account",
  supabaseTable: "Supabase: table",
  supabaseRpc: "Supabase: function (RPC)",
  supabaseFunction: "Supabase: Edge Function",
  supabaseStorage: "Supabase: storage",
  supabaseUser: "Supabase: current user",
  supabaseStream: "Supabase: live rows",
  supabaseStreamStop: "Supabase: stop listening",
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
const varName = (ctx: FlowCtx, id: string | undefined): string => ctx.variables.find((v) => v.id === id)?.name ?? "?";
const SUPABASE_FILTER_SYMBOL: Record<SupabaseFilterOp, string> = { eq: "=", neq: "≠", gt: ">", gte: "≥", lt: "<", lte: "≤", like: "~", ilike: "~*", in: "in", is: "is" };
const SUPABASE_FILTER_LABEL: Record<SupabaseFilterOp, string> = { eq: "equals", neq: "not equal", gt: "greater than", gte: "at least", lt: "less than", lte: "at most", like: "matches", ilike: "matches (ignore case)", in: "one of (comma-separated)", is: "is (null / true / false)" };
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
    case "setMany":
      return `${body.changes.map((c) => `${varName(ctx, c.variableId)} ${c.op === "set" ? "=" : c.op === "increment" ? "+=" : c.op === "decrement" ? "−=" : c.op === "toggle" ? "toggle" : "reset"}`).join(", ")}`;
    case "call":
      return `${body.name}(${(body.args ?? []).map((a) => opText(a, ctx)).join(", ")})${body.output ? ` → ${body.output.name}` : ""}${body.await ? " · await" : ""}`;
    case "if":
      return conditionText(body.condition, ctx);
    case "elseIf":
      return `else if ${conditionText(body.condition, ctx)}`;
    case "forEach":
      return `each of ${varName(ctx, body.listVariableId)} → ${varName(ctx, body.itemVariableId)}${body.indexVariableId ? ` (#${varName(ctx, body.indexVariableId)})` : ""}${body.max ? ` · max ${body.max}` : ""}`;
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
    case "log":
      return opText(body.message, ctx);
    case "cacheSet":
      return `cache ${body.key}`;
    case "cacheGet":
      return `uncache ${body.key} → ${varName(ctx, body.variableId)}`;
    case "streamListen":
      return `listen ${body.key} → ${varName(ctx, body.variableId)}`;
    case "streamStop":
      return `stop ${body.key}`;
    case "setAsync":
      return `${body.op} → ${varName(ctx, body.statusVariableId)}${body.dataVariableId ? ` + ${varName(ctx, body.dataVariableId)}` : ""}${body.errorVariableId ? ` + ${varName(ctx, body.errorVariableId)}` : ""}`;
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
    case "analytics":
      return `log ${body.eventName}`;
    case "adMob":
      return `${body.format} ad`;
    case "iap":
      return `buy ${body.productId}`;
    case "analytics":
      return `log ${body.eventName}`;
    case "adMob":
      return `${body.format} ad`;
    case "iap":
      return `buy ${body.productId}`;
    case "fcm":
      return body.op === "token" ? `FCM token → ${varName(ctx, body.variableId)}` : body.op === "permission" ? "FCM permission" : `${body.op} topic`;
    case "fileStorage":
      return `${body.op} ${opText(body.filename, ctx)}`;
    case "localNotification":
      return `notify ${opText(body.title, ctx)}`;
    case "permission":
      return `ask ${body.permission}`;
    case "imagePicker":
      return `${body.source} image${body.variableId ? ` → ${varName(ctx, body.variableId)}` : ""}`;
    case "firebaseAuth":
      return body.op === "signOut" ? "Firebase sign out" : `Firebase ${body.op}`;
    case "firestore":
      return `${body.op} ${body.collection}${body.variableId ? ` → ${varName(ctx, body.variableId)}` : ""}`;
    case "supabaseAuth":
      return body.op === "signOut" ? "sign out" : body.op === "oauth" ? `sign in with ${body.provider ?? "?"}` : body.op === "updateUser" ? "update user data" : body.op === "resetPassword" ? `reset password for ${body.email ? opText(body.email, ctx) : ""}`.trim() : body.op === "magicLink" ? `email link → ${body.email ? opText(body.email, ctx) : ""}`.trim() : `${body.op === "signUp" ? "sign up" : "sign in"} ${body.email ? opText(body.email, ctx) : ""}`.trim();
    case "supabaseTable": {
      const filters = body.filters.map((f) => `${f.column} ${SUPABASE_FILTER_SYMBOL[f.op ?? "eq"]} ${opText(f.value, ctx)}`).join(", ");
      const tail = body.op === "select" ? ` → ${varName(ctx, body.variableId)}${body.single ? " (one)" : ""}${body.limit ? ` · ${body.limit}` : ""}` : body.op === "upsert" && body.onConflict ? ` · on ${body.onConflict}` : "";
      return `${body.op} ${body.table || "?"}${filters ? ` where ${filters}` : ""}${tail}`;
    }
    case "supabaseRpc":
      return `rpc ${body.name || "?"}${body.args ? " (args)" : ""}${body.variableId ? ` → ${varName(ctx, body.variableId)}` : ""}`;
    case "supabaseFunction":
      return `invoke ${body.name || "?"}${body.body ? " (body)" : ""}${body.variableId ? ` → ${varName(ctx, body.variableId)}` : ""}`;
    case "supabaseStorage":
      return `${body.op} ${body.bucket || "?"}/${opText(body.path, ctx)}${body.into ? ` → ${varName(ctx, body.into)}` : ""}`;
    case "supabaseUser": {
      const filled = ([body.idInto, body.emailInto, body.signedInInto] as (string | undefined)[]).filter(Boolean).map((id) => varName(ctx, id));
      return `read user${filled.length ? ` → ${filled.join(", ")}` : ""}`;
    }
    case "supabaseStream":
      return `listen ${body.table || "?"} → ${varName(ctx, body.variableId)}`;
    case "supabaseStreamStop":
      return `stop "${body.key}"`;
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

const jsonVars = (ctx: FlowCtx) => ctx.variables.filter((v) => v.type === "json");
const varsTyped = (ctx: FlowCtx, type: StateVariableType) => ctx.variables.filter((v) => v.type === type);

/** Filter rows of a table or a live stream. Every filter must match; the operator is shown next to the column. */
function SupabaseFilters({ filters, scope, ops, onChange }: { filters: readonly SupabaseFilter[]; scope: OperandScope; ops: readonly SupabaseFilterOp[]; onChange: (next: SupabaseFilter[]) => void }) {
  const patch = (i: number, change: Partial<SupabaseFilter>) => onChange(filters.map((f, j) => (j === i ? { ...f, ...change } : f)));
  return (
    <div className="grid gap-1">
      {filters.map((f, i) => {
        const op = f.op ?? "eq";
        return (
          <div key={i} className="grid gap-1 rounded border border-[var(--studio-border)] p-1.5">
            <div className="flex items-center gap-1">
              <div className="min-w-0 flex-1">
                <DraftInput label={`Filter column ${i + 1}`} value={f.column} mono placeholder="column" onCommit={(column) => patch(i, { column })} />
              </div>
              <div className="w-[122px] shrink-0">
                <SimpleSelect label={`Filter operator ${i + 1}`} value={op} options={ops.map((o) => ({ value: o, label: SUPABASE_FILTER_SYMBOL[o] }))} onValueChange={(value) => patch(i, { op: value as SupabaseFilterOp })} />
              </div>
              <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]" aria-label={`Remove filter ${i + 1}`} onClick={() => onChange(filters.filter((_, j) => j !== i))}>
                <Trash2 size={12} aria-hidden />
              </button>
            </div>
            {op === "is" ? (
              <SimpleSelect
                label={`Filter value ${i + 1}`}
                value={f.value.type === "value" ? String(f.value.value) : "null"}
                options={[{ value: "null", label: "null" }, { value: "true", label: "true" }, { value: "false", label: "false" }]}
                onValueChange={(value) => patch(i, { value: value === "null" ? { type: "value", value: "null" } : { type: "value", value: value === "true" } })}
              />
            ) : (
              <OperandEditor label={`Filter value ${i + 1}`} value={f.value} scope={scope} onChange={(value) => patch(i, { value })} />
            )}
            <p className="text-[10px] text-[var(--studio-muted)]">{SUPABASE_FILTER_LABEL[op]}</p>
          </div>
        );
      })}
      {filters.length < SUPABASE_FILTER_LIMIT && (
        <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label="Add filter" onClick={() => onChange([...filters, { column: "id", value: { type: "value", value: "" } }])}>
          <Plus size={12} aria-hidden /> Add filter
        </button>
      )}
    </div>
  );
}

/** Sort order of a select, with a direction per column. */
function SupabaseOrderEditor({ order, onChange }: { order: readonly SupabaseOrder[]; onChange: (next: SupabaseOrder[]) => void }) {
  return (
    <div className="grid gap-1">
      {order.map((o, i) => (
        <div key={i} className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <DraftInput label={`Order column ${i + 1}`} value={o.column} mono placeholder="column" onCommit={(column) => onChange(order.map((x, j) => (j === i ? { ...x, column } : x)))} />
          </div>
          <div className="w-[104px] shrink-0">
            <SimpleSelect label={`Order direction ${i + 1}`} value={o.ascending ? "asc" : "desc"} options={[{ value: "asc", label: "A → Z ↑" }, { value: "desc", label: "Z → A ↓" }]} onValueChange={(v) => onChange(order.map((x, j) => (j === i ? { ...x, ascending: v === "asc" } : x)))} />
          </div>
          <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]" aria-label={`Remove order ${i + 1}`} onClick={() => onChange(order.filter((_, j) => j !== i))}>
            <Trash2 size={12} aria-hidden />
          </button>
        </div>
      ))}
      {order.length < SUPABASE_ORDER_LIMIT && (
        <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label="Add sort column" onClick={() => onChange([...order, { column: "id", ascending: true }])}>
          <Plus size={12} aria-hidden /> Add sort column
        </button>
      )}
    </div>
  );
}

/** Maps JSON paths of a response body into state variables, without a Parse JSON + Get from JSON chain. */
function ResponseBindingsField({ bindings, variables, onChange }: { bindings: readonly { variableId: string; path: string }[]; variables: readonly StateVariable[]; onChange: (next: { variableId: string; path: string }[]) => void }) {
  const jsonVars = variables.filter((v) => v.type === "json");
  const all = variables.filter((v) => v.type !== "json");
  return (
    <div className="grid gap-1">
      {bindings.map((b, i) => (
        <div key={i} className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <DraftInput label={`Result ${i + 1} path`} value={b.path} mono placeholder="data.user.name" onCommit={(path) => onChange(bindings.map((x, j) => (j === i ? { ...x, path } : x)))} />
          </div>
          <div className="w-[110px] shrink-0">
            <SimpleSelect label={`Result ${i + 1} variable`} value={b.variableId} placeholder="Variable…" options={[...all, ...jsonVars].map((v) => ({ value: v.id, label: `${v.name} (${v.type})` }))} onValueChange={(variableId) => onChange(bindings.map((x, j) => (j === i ? { ...x, variableId } : x)))} />
          </div>
          <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]" aria-label={`Remove result ${i + 1}`} onClick={() => onChange(bindings.filter((_, j) => j !== i))}>
            <Trash2 size={12} aria-hidden />
          </button>
        </div>
      ))}
      {bindings.length < 8 && (
        <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label="Add a response binding" onClick={() => onChange([...bindings, { variableId: all[0]?.id ?? jsonVars[0]?.id ?? "", path: "" }])}>
          <Plus size={12} aria-hidden /> Read a value from the response
        </button>
      )}
    </div>
  );
}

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
    case "setMany": {
      const setChange = (i: number, change: (typeof body.changes)[number]) => onChange({ ...body, changes: body.changes.map((c, j) => (j === i ? change : c)) });
      return (
        <div className="grid gap-3">
          {body.changes.map((change, i) => {
            const v = ctx.variables.find((x) => x.id === change.variableId);
            return (
              <div key={i} className="grid gap-1 rounded border border-[var(--studio-border)] p-1.5">
                <div className="flex items-center gap-1">
                  <div className="min-w-0 flex-1">
                    <SimpleSelect
                      label={`Variable ${i + 1}`}
                      value={change.variableId}
                      options={[...ctx.variables.filter((x) => x.type !== "json").map((x) => ({ value: x.id, label: x.name })), ...(v ? [] : [{ value: change.variableId, label: "Unavailable variable" }])]}
                      onValueChange={(variableId) => {
                        const next = ctx.variables.find((x) => x.id === variableId);
                        if (next) setChange(i, { variableId, op: "reset" });
                      }}
                    />
                  </div>
                  <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]" aria-label={`Remove update ${i + 1}`} onClick={() => onChange({ ...body, changes: body.changes.filter((_, j) => j !== i) })}>
                    <Trash2 size={12} aria-hidden />
                  </button>
                </div>
                <SimpleSelect
                  label={`Operation ${i + 1}`}
                  value={change.op}
                  options={OPS_FOR(v?.type)}
                  onValueChange={(op) => {
                    const o = op as (typeof change.op);
                    setChange(i, { ...change, op: o, ...(o === "set" && v ? { value: { type: "value", value: defaultInitial(v.type) } } : o === "increment" || o === "decrement" ? { value: { type: "value", value: 1 } } : { value: undefined }) });
                  }}
                />
                {change.value && (
                  <OperandEditor label={`Value ${i + 1}`} value={change.value} scope={scope} onChange={(value) => setChange(i, { ...change, value })} />
                )}
              </div>
            );
          })}
          {body.changes.length < SET_MANY_LIMIT && (
            <button
              type="button"
              className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]"
              aria-label="Add a variable to update"
              onClick={() => {
                const first = ctx.variables.find((x) => x.type !== "json" && !body.changes.some((c) => c.variableId === x.id));
                if (first) onChange({ ...body, changes: [...body.changes, { variableId: first.id, op: "reset" }] });
              }}
            >
              <Plus size={12} aria-hidden /> Add a variable to update
            </button>
          )}
          <p className="text-[11px] text-[var(--studio-muted)]">Writes happen top to bottom in one step, up to {SET_MANY_LIMIT} variables. Only variables that fit the operation are offered.</p>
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
    case "elseIf":
      return (
        <Field label="Else if">
          <ConditionEditor label="Condition" value={body.condition} scope={scope} onChange={(condition) => onChange({ ...body, condition })} />
          <p className="text-[11px] text-[var(--studio-muted)]">Connect this to the ✗ port of an If (or another Else if). ✓ runs when this condition holds; the last ✗ can hold the final else.</p>
        </Field>
      );
    case "forEach": {
      const jsonVars = ctx.variables.filter((v) => v.type === "json");
      const intVars = ctx.variables.filter((v) => v.type === "int");
      return (
        <div className="grid gap-3">
          <Field label="List to walk (JSON variable)">
            <SimpleSelect label="List variable" value={body.listVariableId} options={jsonVars.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(listVariableId) => onChange({ ...body, listVariableId, ...(listVariableId === body.itemVariableId ? { itemVariableId: jsonVars.find((v) => v.id !== listVariableId)?.id ?? "" } : {}) })} />
          </Field>
          <Field label="Current item (JSON variable)">
            <SimpleSelect label="Item variable" value={body.itemVariableId} options={jsonVars.filter((v) => v.id !== body.listVariableId).map((v) => ({ value: v.id, label: v.name }))} onValueChange={(itemVariableId) => onChange({ ...body, itemVariableId })} />
          </Field>
          <Field label="Position (optional)">
            <SimpleSelect label="Index variable" value={body.indexVariableId} placeholder="Don't save the position" options={intVars.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(id) => onChange({ ...body, indexVariableId: id || undefined })} />
          </Field>
          <Field label="Max items (optional)">
            <input type="number" min={1} max={FLOW_REPEAT_MAX} className="studio-input h-7" aria-label="Max items" placeholder={`all (up to ${FLOW_REPEAT_MAX})`} value={body.max ?? ""} onChange={(e) => onChange({ ...body, max: e.target.value === "" ? undefined : Math.min(FLOW_REPEAT_MAX, Math.max(1, Math.round(Number(e.target.value)))) })} />
          </Field>
          <p className="text-[11px] text-[var(--studio-muted)]">The item variable is replaced on each turn; “body” runs once per item and “next” runs after the loop. Use Get from JSON to read a field out of the item.</p>
        </div>
      );
    }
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
    case "cacheSet":
    case "cacheGet":
      return (
        <div className="grid gap-3">
          <Field label="Cache key">
            <DraftInput label="Cache key" value={body.key} mono placeholder="user.profile" onCommit={(key) => onChange({ ...body, key })} />
          </Field>
          {body.type === "cacheSet" ? (
            <Field label="Text to store">
              <OperandEditor label="Cached value" value={body.value} scope={scope} onChange={(value) => onChange({ ...body, value })} />
            </Field>
          ) : (
            <Field label="Put it in">
              <SimpleSelect label="Cache variable" value={body.variableId} options={ctx.variables.filter((v) => v.type === "string" || v.type === "json").map((v) => ({ value: v.id, label: `${v.name} (${v.type})` }))} onValueChange={(variableId) => onChange({ ...body, variableId })} />
            </Field>
          )}
          <p className="text-[11px] text-[var(--studio-muted)]">Stored on the device with shared_preferences. Useful for showing the last fetched data while offline.</p>
        </div>
      );
    case "streamListen": {
      const strings = ctx.variables.filter((v) => v.type === "string");
      const endpoints = ctx.connections.filter((c) => c.kind === "websocket" || c.kind === "sse").flatMap((c) => c.endpoints.map((e) => ({ value: `${c.id}\0${e.id}`, label: `${c.name}.${e.name}`, connectionId: c.id, endpointId: e.id })));
      return (
        <div className="grid gap-3">
          <Field label="Endpoint">
            <SimpleSelect label="Stream endpoint" value={`${body.connectionId}\0${body.endpointId}`} placeholder="Add a WebSocket or SSE connection first" options={endpoints} onValueChange={(value) => { const e = endpoints.find((x) => x.value === value); if (e) onChange({ ...body, connectionId: e.connectionId, endpointId: e.endpointId }); }} />
          </Field>
          <Field label="Name">
            <DraftInput label="Stream name" value={body.key} mono onCommit={(key) => onChange({ ...body, key })} />
          </Field>
          <Field label="Put messages in">
            <SimpleSelect label="Stream variable" value={body.variableId} options={strings.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(variableId) => onChange({ ...body, variableId })} />
          </Field>
        </div>
      );
    }
    case "streamStop":
      return (
        <Field label="Stream to stop">
          <DraftInput label="Stream name to stop" value={body.key} mono onCommit={(key) => onChange({ ...body, key })} />
        </Field>
      );
    case "setAsync": {
      const strings = ctx.variables.filter((v) => v.type === "string");
      const jsons = ctx.variables.filter((v) => v.type === "json");
      return (
        <div className="grid gap-3">
          <Field label="Phase">
            <SimpleSelect label="Async phase" value={body.op} options={[{ value: "start", label: "Loading" }, { value: "success", label: "Data ready" }, { value: "failure", label: "Failed" }]} onValueChange={(op) => onChange({ ...body, op: op as typeof body.op })} />
          </Field>
          <Field label="Status variable (text)">
            <SimpleSelect label="Status variable" value={body.statusVariableId} options={strings.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(statusVariableId) => onChange({ ...body, statusVariableId })} />
          </Field>
          {body.op !== "failure" && (
            <Field label="Data variable (JSON)">
              <SimpleSelect label="Async data variable" value={body.dataVariableId} options={jsons.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(dataVariableId) => onChange({ ...body, dataVariableId })} />
            </Field>
          )}
          {body.op === "success" && (
            <Field label="Data (JSON text)">
              <OperandEditor label="Async data" value={body.data ?? { type: "value", value: "null" }} scope={scope} onChange={(data) => onChange({ ...body, data })} />
            </Field>
          )}
          {body.op === "failure" && (
            <>
              <Field label="Error variable (text)">
                <SimpleSelect label="Async error variable" value={body.errorVariableId} options={strings.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(errorVariableId) => onChange({ ...body, errorVariableId })} />
              </Field>
              <Field label="Error message">
                <OperandEditor label="Error message" value={body.message ?? { type: "value", value: "" }} scope={scope} onChange={(message) => onChange({ ...body, message })} />
              </Field>
            </>
          )}
          <p className="text-[11px] text-[var(--studio-muted)]">Drives an AsyncBuilder: loading shows its spinner, data shows the child, failure shows the error text.</p>
        </div>
      );
    }
    case "log":
      return (
        <Field label="Message">
          <OperandEditor label="Message" value={body.message} scope={scope} onChange={(message) => onChange({ ...body, message })} />
          <p className="text-[11px] text-[var(--studio-muted)]">Prints the value to the console while the app runs. Use # to insert a variable or a result.</p>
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
          <Field label="Response values">
            <ResponseBindingsField bindings={body.result ?? []} variables={ctx.variables} onChange={(result) => onChange({ ...body, result: result.length ? result : undefined })} />
            <p className="text-[11px] text-[var(--studio-muted)]">Reads a JSON path of the response body into a variable (text, number, yes/no or JSON) — no Parse JSON block needed. A non-JSON body keeps the variables as they are.</p>
          </Field>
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
          <Field label="Response values">
            <ResponseBindingsField bindings={body.result ?? []} variables={ctx.variables} onChange={(result) => onChange({ ...body, result: result.length ? result : undefined })} />
            <p className="text-[11px] text-[var(--studio-muted)]">Reads a JSON path of the response body into a variable (text, number, yes/no or JSON) — no Parse JSON block needed. A non-JSON body keeps the variables as they are.</p>
          </Field>
          <p className="text-[11px] text-[var(--studio-muted)]">Connections and endpoints are defined in the Logic tab. Times out after 30 s. “error” runs on a network error or timeout.</p>
        </div>
      );
    }
    case "analytics":
      return (
        <div className="grid gap-2">
          <DraftInput label="Event name" value={body.eventName} onCommit={(eventName) => onChange({ ...body, eventName })} />
          <OperandEditor label="Parameters (JSON)" value={body.params ?? { type: "value", value: "" }} scope={scope} onChange={(params: Operand) => onChange({ ...body, params })} />
        </div>
      );
    case "adMob":
      return (
        <div className="grid gap-2">
          <SimpleSelect label="Format" value={body.format} options={[{ value: "banner", label: "Banner" }, { value: "interstitial", label: "Interstitial" }]} onValueChange={(format) => onChange({ ...body, format: format as typeof body.format })} />
          <DraftInput label="Ad unit id" value={body.adUnitId} mono onCommit={(adUnitId) => onChange({ ...body, adUnitId })} />
        </div>
      );
    case "iap":
      return (
        <div className="grid gap-2">
          <DraftInput label="Product id" value={body.productId} mono onCommit={(productId) => onChange({ ...body, productId })} />
        </div>
      );
    case "analytics":
      return (
        <div className="grid gap-2">
          <DraftInput label="Event name" value={body.eventName} onCommit={(eventName) => onChange({ ...body, eventName })} />
        </div>
      );
    case "adMob":
      return (
        <div className="grid gap-2">
          <SimpleSelect label="Format" value={body.format} options={[{ value: "banner", label: "Banner" }, { value: "interstitial", label: "Interstitial" }]} onValueChange={(format) => onChange({ ...body, format: format as typeof body.format })} />
          <DraftInput label="Ad unit id" value={body.adUnitId} mono onCommit={(adUnitId) => onChange({ ...body, adUnitId })} />
        </div>
      );
    case "iap":
      return (
        <div className="grid gap-2">
          <DraftInput label="Product id" value={body.productId} mono onCommit={(productId) => onChange({ ...body, productId })} />
        </div>
      );
    case "fcm":
      return (
        <div className="grid gap-2">
          <SimpleSelect label="Operation" value={body.op} options={["token", "permission", "subscribe", "unsubscribe"].map((op) => ({ value: op, label: op }))} onValueChange={(op) => onChange({ ...body, op: op as typeof body.op })} />
          {(body.op === "subscribe" || body.op === "unsubscribe") && <OperandEditor label="Topic" value={body.topic ?? { type: "value", value: "news" }} scope={scope} onChange={(topic: Operand) => onChange({ ...body, topic })} />}
        </div>
      );
    case "fileStorage":
      return (
        <div className="grid gap-2">
          <SimpleSelect label="Operation" value={body.op} options={["save", "load", "delete"].map((op) => ({ value: op, label: op }))} onValueChange={(op) => onChange({ ...body, op: op as typeof body.op })} />
          <OperandEditor label="Filename" value={body.filename} scope={scope} onChange={(filename: Operand) => onChange({ ...body, filename })} />
          {body.op === "save" && <OperandEditor label="Content" value={body.data ?? { type: "value", value: "" }} scope={scope} onChange={(data: Operand) => onChange({ ...body, data })} />}
        </div>
      );
    case "localNotification":
      return (
        <div className="grid gap-2">
          <OperandEditor label="Title" value={body.title} scope={scope} onChange={(title: Operand) => onChange({ ...body, title })} />
          <OperandEditor label="Body" value={body.body ?? { type: "value", value: "" }} scope={scope} onChange={(value: Operand) => onChange({ ...body, body: value })} />
        </div>
      );
    case "permission":
      return (
        <div className="grid gap-2">
          <SimpleSelect label="Permission" value={body.permission} options={["camera", "photos", "location", "notification", "microphone"].map((p) => ({ value: p, label: p }))} onValueChange={(permission) => onChange({ ...body, permission: permission as typeof body.permission })} />
        </div>
      );
    case "imagePicker":
      return (
        <div className="grid gap-2">
          <SimpleSelect label="Source" value={body.source} options={[{ value: "gallery", label: "Gallery" }, { value: "camera", label: "Camera" }]} onValueChange={(source) => onChange({ ...body, source: source as typeof body.source })} />
        </div>
      );
    case "firebaseAuth": {
      return (
        <div className="grid gap-2">
          <Field label="Operation">
            <SimpleSelect label="Operation" value={body.op} options={[{ value: "signIn", label: "Sign in" }, { value: "signUp", label: "Sign up" }, { value: "signOut", label: "Sign out" }]} onValueChange={(op) => onChange({ ...body, op: op as typeof body.op })} />
          </Field>
          {body.op !== "signOut" && (
            <>
              <OperandEditor label="Email" value={body.email ?? { type: "value", value: "" }} scope={scope} onChange={(email: Operand) => onChange({ ...body, email })} />
              <OperandEditor label="Password" value={body.password ?? { type: "value", value: "" }} scope={scope} onChange={(password: Operand) => onChange({ ...body, password })} />
            </>
          )}
          <p className="text-[11px] text-[var(--studio-muted)]">Uses the Firebase connection from the Logic tab. Keys come from --dart-define, never from the project file.</p>
        </div>
      );
    }
    case "firestore": {
      return (
        <div className="grid gap-2">
          <Field label="Operation">
            <SimpleSelect label="Operation" value={body.op} options={["get", "add", "set", "delete"].map((op) => ({ value: op, label: op }))} onValueChange={(op) => onChange({ ...body, op: op as typeof body.op })} />
          </Field>
          <DraftInput label="Collection" value={body.collection} mono onCommit={(collection) => onChange({ ...body, collection })} />
          {body.op !== "add" && <OperandEditor label="Document id" value={body.documentId ?? { type: "value", value: "" }} scope={scope} onChange={(documentId: Operand) => onChange({ ...body, documentId })} />}
          {(body.op === "add" || body.op === "set") && <OperandEditor label="Data (JSON)" value={body.data ?? { type: "value", value: "{}" }} scope={scope} onChange={(data: Operand) => onChange({ ...body, data })} />}
        </div>
      );
    }
    case "supabaseAuth": {
      const labels: Record<SupabaseAuthOp, string> = {
        signUp: "Sign up with email", signIn: "Sign in with password", signOut: "Sign out",
        magicLink: "Email me a magic link", resetPassword: "Email a password reset",
        oauth: "Sign in with a provider", updateUser: "Update my user data",
      };
      const fields: Record<SupabaseAuthOp, ("email" | "password" | "provider" | "data")[]> = {
        signUp: ["email", "password"], signIn: ["email", "password"], signOut: [],
        magicLink: ["email"], resetPassword: ["email"], oauth: ["provider"], updateUser: ["data"],
      };
      const change = (op: SupabaseAuthOp): NodeBody => {
        const keep = fields[op];
        return {
          type: "supabaseAuth", op,
          ...(keep.includes("email") ? { email: body.email ?? { type: "value", value: "" } } : {}),
          ...(keep.includes("password") ? { password: body.password ?? { type: "value", value: "" } } : {}),
          ...(keep.includes("provider") ? { provider: body.provider ?? "google" } : {}),
          ...(keep.includes("data") ? { data: body.data ?? { type: "value", value: "{}" } } : {}),
        };
      };
      const wanted = fields[body.op];
      return (
        <div className="grid gap-3">
          <Field label="Action">
            <SimpleSelect label="Account action" value={body.op} options={SUPABASE_AUTH_OPS.map((o) => ({ value: o, label: labels[o] }))} onValueChange={(op) => onChange(change(op as SupabaseAuthOp))} />
          </Field>
          {wanted.includes("email") && (
            <Field label="Email">
              <OperandEditor label="Email" value={body.email ?? { type: "value", value: "" }} scope={scope} onChange={(email) => onChange({ ...body, email })} />
            </Field>
          )}
          {wanted.includes("password") && (
            <Field label="Password">
              <OperandEditor label="Password" value={body.password ?? { type: "value", value: "" }} scope={scope} onChange={(password) => onChange({ ...body, password })} />
            </Field>
          )}
          {wanted.includes("provider") && (
            <Field label="Provider">
              <SimpleSelect label="Sign-in provider" value={body.provider ?? "google"} options={SUPABASE_OAUTH_PROVIDERS.map((p) => ({ value: p, label: p[0].toUpperCase() + p.slice(1) }))} onValueChange={(provider) => onChange({ ...body, provider: provider as SupabaseOAuthProvider })} />
            </Field>
          )}
          {wanted.includes("data") && (
            <Field label="User data (JSON text)">
              <OperandEditor label="User data" value={body.data ?? { type: "value", value: "{}" }} scope={scope} onChange={(data) => onChange({ ...body, data })} />
            </Field>
          )}
          <p className="text-[11px] text-[var(--studio-muted)]">Needs a Supabase connection (Logic tab). “error” runs when it fails (wrong password, no network, cancelled sign-in).</p>
        </div>
      );
    }
    case "supabaseTable": {
      const labels: Record<SupabaseTableOp, string> = { select: "Select rows", insert: "Insert", upsert: "Insert or update (upsert)", update: "Update", delete: "Delete" };
      const targets = jsonVars(ctx);
      const change = (op: SupabaseTableOp): NodeBody => {
        const { columns: _c, order: _o, limit: _l, offset: _of, single: _s, onConflict: _oc, data: _d, variableId: _v, ...rest } = body;
        void _c; void _o; void _l; void _of; void _s; void _oc; void _d; void _v;
        const base: NodeBody = { ...rest, op, filters: op === "insert" || op === "upsert" ? [] : body.filters };
        if (op === "select") return { ...base, ...(targets[0] ? { variableId: body.variableId ?? targets[0].id } : {}) };
        if (op === "delete") return base;
        if (op === "upsert") return { ...base, data: body.data ?? { type: "value", value: "{}" }, ...(body.onConflict ? { onConflict: body.onConflict } : {}) };
        return { ...base, data: body.data ?? { type: "value", value: "{}" } };
      };
      const setOrder = (order: SupabaseOrder[]) => onChange({ ...body, order: order.length ? order : undefined });
      return (
        <div className="grid gap-3">
          <Field label="Operation">
            <SimpleSelect label="Table operation" value={body.op} options={SUPABASE_TABLE_OPS.map((o) => ({ value: o, label: labels[o] }))} onValueChange={(op) => onChange(change(op as SupabaseTableOp))} />
          </Field>
          <Field label="Table">
            <DraftInput label="Table name" value={body.table} mono placeholder="todos" onCommit={(table) => onChange({ ...body, table })} />
          </Field>
          {body.op !== "insert" && body.op !== "upsert" && (
            <Field label={body.op === "select" ? "Only rows where (optional)" : "Rows where"}>
              <SupabaseFilters filters={body.filters} scope={scope} ops={SUPABASE_FILTER_OPS} onChange={(filters) => onChange({ ...body, filters })} />
            </Field>
          )}
          {body.op === "select" && (
            <>
              <Field label="Columns (optional)">
                <DraftInput label="Columns" value={body.columns ?? ""} mono placeholder="id,title,author(name)" max={300} onCommit={(columns) => onChange(withOptional(body, "columns", columns))} />
                <p className="text-[11px] text-[var(--studio-muted)]">PostgREST column list; leave empty for all columns.</p>
              </Field>
              <Field label="Sort by (optional)">
                <SupabaseOrderEditor order={body.order ?? []} onChange={setOrder} />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Max rows">
                  <input type="number" min={1} max={SUPABASE_ROW_LIMIT} className="studio-input h-7" aria-label="Max rows" placeholder="all" value={body.limit ?? ""} onChange={(e) => onChange({ ...body, limit: e.target.value === "" ? undefined : Math.min(SUPABASE_ROW_LIMIT, Math.max(1, Math.round(Number(e.target.value)))) })} />
                </Field>
                <Field label="Skip rows">
                  <input type="number" min={0} className="studio-input h-7" aria-label="Skip rows" placeholder="0" value={body.offset ?? ""} onChange={(e) => onChange({ ...body, offset: e.target.value === "" ? undefined : Math.max(0, Math.round(Number(e.target.value))) })} />
                </Field>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label="Get a single row" checked={body.single === true} onChange={(e) => onChange({ ...body, single: e.target.checked ? true : undefined })} />
                Get one row (or null) instead of a list
              </label>
              <Field label="Put the rows in JSON variable">
                <SimpleSelect label="JSON variable for the rows" value={body.variableId} placeholder="Choose a JSON variable…" options={targets.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(variableId) => onChange({ ...body, variableId })} />
              </Field>
            </>
          )}
          {(body.op === "insert" || body.op === "upsert" || body.op === "update") && (
            <Field label="Data (JSON text)">
              <OperandEditor label="Data" value={body.data ?? { type: "value", value: "{}" }} scope={scope} onChange={(data) => onChange({ ...body, data })} />
            </Field>
          )}
          {body.op === "upsert" && (
            <Field label="Conflict column">
              <DraftInput label="Conflict column" value={body.onConflict ?? ""} mono placeholder="id" max={120} onCommit={(onConflict) => onChange(withOptional(body, "onConflict", onConflict))} />
              <p className="text-[11px] text-[var(--studio-muted)]">A row is updated when this column matches (e.g. <code>id</code> or <code>user_id,day</code>).</p>
            </Field>
          )}
          <p className="text-[11px] text-[var(--studio-muted)]">
            {body.op === "select" ? "Rows arrive as a JSON list (or one row with “get one row”): read them with Get from JSON or a list. " : body.op === "delete" || body.op === "update" ? "Add at least one filter so you never touch the whole table. " : ""}“error” runs when the call fails or the data is not valid JSON.
          </p>
        </div>
      );
    }
    case "supabaseRpc":
    case "supabaseFunction": {
      const isRpc = body.type === "supabaseRpc";
      const payload = isRpc ? body.args : body.body;
      const targets = jsonVars(ctx);
      const setPayload = (value: Operand | undefined) => onChange(isRpc ? { ...body, args: value } : { ...body, body: value });
      return (
        <div className="grid gap-3">
          <Field label={isRpc ? "Function name" : "Edge Function name"}>
            <DraftInput label={isRpc ? "Function name" : "Edge Function name"} value={body.name} mono placeholder={isRpc ? "my_function" : "my-function"} onCommit={(name) => onChange({ ...body, name })} />
          </Field>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label="Send JSON payload" checked={payload !== undefined} onChange={(e) => setPayload(e.target.checked ? { type: "value", value: "{}" } : undefined)} />
            Send JSON {isRpc ? "arguments" : "body"}
          </label>
          {payload && (
            <Field label={isRpc ? "Arguments (JSON text)" : "Body (JSON text)"}>
              <OperandEditor label={isRpc ? "Arguments" : "Body"} value={payload} scope={scope} onChange={setPayload} />
            </Field>
          )}
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label="Save the result" checked={body.variableId !== undefined} onChange={(e) => onChange({ ...body, variableId: e.target.checked ? targets[0]?.id : undefined })} />
            Save the result in a JSON variable
          </label>
          {body.variableId && (
            <Field label="Result variable">
              <SimpleSelect label="Result variable" value={body.variableId} options={targets.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(variableId) => onChange({ ...body, variableId })} />
            </Field>
          )}
          <p className="text-[11px] text-[var(--studio-muted)]">
            {isRpc ? "Calls a Postgres function with rpc(). " : "Invokes a Supabase Edge Function. "}Needs a Supabase connection (Logic tab). “error” runs on failure.
          </p>
        </div>
      );
    }
    case "supabaseStorage": {
      const labels: Record<(typeof SUPABASE_STORAGE_OPS)[number], string> = { publicUrl: "Get a public URL", signedUrl: "Get a temporary URL", remove: "Delete files" };
      const targets = varsTyped(ctx, "string");
      const change = (op: typeof body.op): NodeBody => {
        const { seconds: _s, into: _i, ...rest } = body;
        void _s; void _i;
        if (op === "remove") return rest;
        return { ...rest, op, ...(targets[0] ? { into: body.into ?? targets[0].id } : {}) };
      };
      return (
        <div className="grid gap-3">
          <Field label="Action">
            <SimpleSelect label="Storage action" value={body.op} options={SUPABASE_STORAGE_OPS.map((o) => ({ value: o, label: labels[o] }))} onValueChange={(op) => onChange(change(op as typeof body.op))} />
          </Field>
          <Field label="Bucket">
            <DraftInput label="Bucket" value={body.bucket} mono placeholder="avatars" onCommit={(bucket) => onChange({ ...body, bucket })} />
          </Field>
          <Field label={body.op === "remove" ? "Files to delete (comma-separated paths)" : "File path"}>
            <OperandEditor label={body.op === "remove" ? "File paths" : "File path"} value={body.path} scope={scope} onChange={(path) => onChange({ ...body, path })} />
          </Field>
          {body.op === "signedUrl" && (
            <Field label="Valid for (seconds)">
              <input type="number" min={1} max={31_536_000} className="studio-input h-7" aria-label="URL validity in seconds" value={body.seconds ?? 3600} onChange={(e) => e.target.value !== "" && onChange({ ...body, seconds: Math.min(31_536_000, Math.max(1, Math.round(Number(e.target.value)))) })} />
            </Field>
          )}
          {body.op !== "remove" && (
            <Field label="Put the URL in a text variable">
              <SimpleSelect label="Text variable for the URL" value={body.into} options={targets.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(into) => onChange({ ...body, into })} />
            </Field>
          )}
          <p className="text-[11px] text-[var(--studio-muted)]">Needs a Supabase connection and a storage bucket. “error” runs when the file is missing or access is denied.</p>
        </div>
      );
    }
    case "supabaseUser": {
      const slots: { key: "idInto" | "emailInto" | "signedInInto"; label: string; type: StateVariableType }[] = [
        { key: "idInto", label: "User ID", type: "string" },
        { key: "emailInto", label: "Email", type: "string" },
        { key: "signedInInto", label: "Signed in?", type: "bool" },
      ];
      const set = (key: (typeof slots)[number]["key"], id: string | undefined) => {
        const { [key]: _old, ...rest } = body;
        void _old;
        onChange(id ? { ...rest, [key]: id } : rest);
      };
      return (
        <div className="grid gap-3">
          {slots.map((slot) => {
            const options = varsTyped(ctx, slot.type);
            return (
              <Field key={slot.key} label={slot.label}>
                <SimpleSelect label={slot.label} value={body[slot.key]} placeholder={`Don't save ${slot.label.toLowerCase()}`} options={options.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(id) => set(slot.key, id)} />
              </Field>
            );
          })}
          <p className="text-[11px] text-[var(--studio-muted)]">Reads the signed-in user without a network call. Choose at least one variable to fill. “Signed in?” needs a yes/no variable.</p>
        </div>
      );
    }
    case "supabaseStream": {
      const targets = jsonVars(ctx);
      const setOrder = (order: SupabaseOrder[]) => onChange({ ...body, order: order.length ? order : undefined });
      return (
        <div className="grid gap-3">
          <Field label="Stream name">
            <DraftInput label="Stream name" value={body.key} mono placeholder="todos-live" onCommit={(key) => onChange({ ...body, key })} />
            <p className="text-[11px] text-[var(--studio-muted)]">Use this name with “stop listening” to cancel the stream (also allowed on Dispose).</p>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Table">
              <DraftInput label="Table name" value={body.table} mono placeholder="todos" onCommit={(table) => onChange({ ...body, table })} />
            </Field>
            <Field label="Primary key">
              <DraftInput label="Primary key" value={body.primaryKey} mono placeholder="id" onCommit={(primaryKey) => onChange({ ...body, primaryKey })} />
            </Field>
          </div>
          <Field label="Only listen to rows where (optional)">
            <SupabaseFilters filters={body.filters} scope={scope} ops={SUPABASE_STREAM_FILTER_OPS} onChange={(filters) => onChange({ ...body, filters })} />
          </Field>
          <Field label="Sort by (optional)">
            <SupabaseOrderEditor order={body.order ?? []} onChange={setOrder} />
          </Field>
          <Field label="Max rows (optional)">
            <input type="number" min={1} max={SUPABASE_ROW_LIMIT} className="studio-input h-7" aria-label="Max rows" placeholder="all" value={body.limit ?? ""} onChange={(e) => onChange({ ...body, limit: e.target.value === "" ? undefined : Math.min(SUPABASE_ROW_LIMIT, Math.max(1, Math.round(Number(e.target.value)))) })} />
          </Field>
          <Field label="Put the rows in JSON variable">
            <SimpleSelect label="JSON variable for the rows" value={body.variableId} options={targets.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(variableId) => onChange({ ...body, variableId })} />
          </Field>
          <p className="text-[11px] text-[var(--studio-muted)]">The JSON variable holds all rows and updates whenever they change. Needs a Supabase connection and Realtime enabled on the table.</p>
        </div>
      );
    }
    case "supabaseStreamStop": {
      const keys = [...new Set([...ctx.streamKeys, body.key])];
      return (
        <div className="grid gap-3">
          <Field label="Stream to stop">
            {keys.length > 1 ? (
              <SimpleSelect label="Stream to stop" value={body.key} options={keys.map((k) => ({ value: k, label: k }))} onValueChange={(key) => onChange({ ...body, key })} />
            ) : (
              <DraftInput label="Stream to stop" value={body.key} mono onCommit={(key) => onChange({ ...body, key })} />
            )}
          </Field>
          <p className="text-[11px] text-[var(--studio-muted)]">Cancels the listener with this name, so it stops updating the variable. Nothing happens when it is not running.</p>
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

