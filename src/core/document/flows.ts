import { getVariable, type ScalarType, type StateVariableType, type UseOwner } from "./state";

import { firebaseConnection, getConnection, getEndpoint, supabaseConnection, type EndpointInputType } from "./connections";
import { SUPABASE_STREAM_FILTER_OPS, UPDATE_OPS, flowStructure, hasErrorPort, supabaseNameError, type AnyFlow, type SupabaseFilter, type SupabaseOrder } from "./flow-model";
import { functionNameError, type Condition, type Operand, type Step } from "./values";
import { jsonPathSchema } from "./names";
import type { ResponseBinding } from "./flow-model";
import type { ProjectDocument, WidgetNode } from "./types";

/** The value an event hands to a flow, by widget and property. Only these callbacks have one. */
export const EVENT_VALUE_TYPES: Readonly<Record<string, ScalarType>> = {
  "TextField.onChanged": "string",
  "TextField.onSubmitted": "string",
  "Checkbox.onChanged": "bool",
  "Switch.onChanged": "bool",
  "Slider.onChanged": "double",
  "RadioGroup.onChanged": "string",
};
export const eventValueType = (widget: string, prop: string): ScalarType | undefined => EVENT_VALUE_TYPES[`${widget}.${prop}`];

const RESERVED_OUTPUT_NAMES = new Set(["ref", "context", "value"]);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export const isFlow = (v: unknown): v is AnyFlow => isRecord(v) && v.type === "flow" && (Array.isArray(v.steps) || Array.isArray(v.nodes));

/** Every flow found anywhere inside `value` (props, scaffold, instance overrides). */
export function findFlows(value: unknown, out: AnyFlow[] = []): AnyFlow[] {
  if (Array.isArray(value)) value.forEach((v) => findFlows(v, out));
  else if (isRecord(value)) {
    if (isFlow(value)) out.push(value);
    else Object.values(value).forEach((v) => findFlows(v, out));
  }
  return out;
}

/** Screen ids targeted by `navigate` actions or steps anywhere inside `value`. */
export function navigationTargets(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v) => navigationTargets(v, out));
  else if (isRecord(value)) {
    if (value.type === "navigate" && typeof value.screenId === "string") out.push(value.screenId);
    Object.values(value).forEach((v) => navigationTargets(v, out));
  }
  return out;
}

/** Visits every step of `steps`, depth first (branches included). */
export function walkSteps(steps: readonly Step[], visit: (step: Step) => void): void {
  for (const step of steps) {
    visit(step);
    if (step.type === "if" || step.type === "elseIf" || step.type === "dialog" || step.type === "validateForm") {
      walkSteps(step.then, visit);
      walkSteps(step.else ?? [], visit);
    }
    if (step.type === "call" || hasErrorPort(step.type)) walkSteps((step as { onError?: Step[] }).onError ?? [], visit);
    if (step.type === "repeat" || step.type === "while" || step.type === "forEach") walkSteps(step.body, visit);
  }
}

/** Blocks that always await (the widget may be gone afterwards). */
const ASYNC_BLOCKS: ReadonlySet<string> = new Set(["wait", "dialog", "sheet", "http", "endpoint", "analytics", "adMob", "iap", "fcm", "fileStorage", "localNotification", "permission", "imagePicker", "firebaseAuth", "firestore", "supabaseAuth", "supabaseTable", "supabaseRpc", "supabaseFunction", "supabaseStorage", "storage", "openUrl", "copy", "share"]);
export const isAsyncBlock = (type: string): boolean => ASYNC_BLOCKS.has(type);

/** Whether any step awaits something (a waited call or a wait): the flow is then `async`. */
export const flowIsAsync = (steps: readonly Step[]): boolean => {
  let found = false;
  walkSteps(steps, (s) => {
    if ((s.type === "call" && s.await) || ASYNC_BLOCKS.has(s.type)) found = true;
  });
  return found;
};

/** Where a flow reads its event value from: a type, `none` (the callback has no value) or `unknown` (not checked here). */
export type FlowContext = { owner: UseOwner; event: ScalarType | "none" | "unknown" };

type Scope = { outputs: Map<string, ScalarType> };
const numeric = (t: StateVariableType | undefined) => t === "int" || t === "double";
const literalType = (value: string | number | boolean): ScalarType => (typeof value === "string" ? "string" : typeof value === "boolean" ? "bool" : Number.isInteger(value) ? "int" : "double");

/** Whether a value of type `from` can be written to a variable of type `to` (an int fits a double). */
export const assignable = (to: StateVariableType, from: StateVariableType): boolean => to === from || (to === "double" && from === "int");

function operandType(doc: ProjectDocument, op: Operand, scope: Scope, ctx: FlowContext, errors: string[]): StateVariableType | undefined {
  switch (op.type) {
    case "value":
      return literalType(op.value);
    case "variable": {
      const v = getVariable(doc, op.variableId); // a missing variable is reported by the variable checks
      if (v?.type === "json") {
        errors.push(`"${v.name}" is a JSON variable: read a value out of it with Get from JSON first`);
        return undefined;
      }
      return v?.type;
    }
    case "event":
      if (ctx.event === "none") errors.push("This event has no value to use (only text fields, checkboxes, switches, sliders and radio groups do)");
      return ctx.event === "none" || ctx.event === "unknown" ? undefined : ctx.event;
    case "output": {
      const t = scope.outputs.get(op.name);
      if (!t) errors.push(`"${op.name}" is not the output of an earlier call step`);
      return t;
    }
  }
}

const OP_LABEL = { eq: "=", ne: "≠", lt: "<", le: "≤", gt: ">", ge: "≥" } as const;

function checkCondition(doc: ProjectDocument, c: Condition, scope: Scope, ctx: FlowContext, errors: string[]): void {
  if (c.type === "not") return checkCondition(doc, c.item, scope, ctx, errors);
  if (c.type === "and" || c.type === "or") return c.items.forEach((i) => checkCondition(doc, i, scope, ctx, errors));
  const l = operandType(doc, c.left, scope, ctx, errors);
  const r = operandType(doc, c.right, scope, ctx, errors);
  if (!l || !r) return;
  const relational = c.op !== "eq" && c.op !== "ne";
  const comparable = (numeric(l) && numeric(r)) || (!relational && l === r);
  if (!comparable) errors.push(`Cannot compare ${l} ${OP_LABEL[c.op]} ${r}${relational ? " (only numbers can be ordered)" : ""}`);
}

/** Problems of a condition used outside a flow (a widget's visibility or a prop rule): variables only, no event value or call results. */
export function conditionProblems(doc: ProjectDocument, c: Condition, owner: UseOwner): string[] {
  const errors: string[] = [];
  checkCondition(doc, c, { outputs: new Map() }, { owner, event: "none" }, errors);
  return errors.map((m) => (m.startsWith("This event has no value") ? "A condition on a widget can only compare variables and values" : m.includes("is not the output of an earlier call") ? "A condition on a widget can only compare variables and values" : m));
}

const SUPABASE_COLUMNS = /^[A-Za-z0-9_,*():.! ]{1,300}$/;
const SUPABASE_FUNCTION_NAME = /^[A-Za-z0-9_-]{1,63}$/;
const SUPABASE_BUCKET = /^[A-Za-z0-9_.-]{1,63}$/;
const SUPABASE_KEY = /^[A-Za-z0-9_-]{1,63}$/;

/** Filters: valid column names, each (column, operator) once; `is` takes a literal null/true/false, `in`/`like`/`ilike` text; streams support fewer operators. */
function checkSupabaseFilters(doc: ProjectDocument, filters: readonly SupabaseFilter[], scope: Scope, ctx: FlowContext, errors: string[], fail: (m: string) => void, stream: boolean): void {
  const seen = new Set<string>();
  for (const f of filters) {
    const op = f.op ?? "eq";
    const bad = supabaseNameError(f.column);
    if (bad) fail(`filter: ${bad}`);
    else if (seen.has(`${f.column}:${op}`)) fail(`the filter "${f.column} ${op}" is listed twice`);
    seen.add(`${f.column}:${op}`);
    if (stream && !SUPABASE_STREAM_FILTER_OPS.includes(op)) fail(`a realtime stream does not support the "${op}" filter`);
    const t = operandType(doc, f.value, scope, ctx, errors);
    if (op === "is") {
      if (f.value.type !== "value" || !(f.value.value === "null" || typeof f.value.value === "boolean")) fail(`"${f.column} is" takes the value null, true or false`);
    } else if ((op === "in" || op === "like" || op === "ilike") && t && t !== "string") fail(`"${f.column} ${op}" needs text, but the value is a ${t}`);
  }
}

function checkSupabaseOrder(order: readonly SupabaseOrder[] | undefined, fail: (m: string) => void): void {
  const seen = new Set<string>();
  for (const o of order ?? []) {
    const bad = supabaseNameError(o.column);
    if (bad) fail(`order: ${bad}`);
    else if (seen.has(o.column)) fail(`the order column "${o.column}" is listed twice`);
    seen.add(o.column);
  }
}

/** An optional JSON variable that receives a result. */
function checkJsonTarget(doc: ProjectDocument, id: string | undefined, fail: (m: string) => void): void {
  if (!id) return;
  const target = getVariable(doc, id);
  if (!target) fail("the variable to fill does not exist");
  else if (target.type !== "json") fail(`"${target.name}" is ${target.type}, not a JSON variable`);
}

/** The type rules of an `update`, shared with `setMany` so both refuse the same writes. */
function checkUpdate(doc: ProjectDocument, change: { variableId: string; op: (typeof UPDATE_OPS)[number]; value?: Operand }, scope: Scope, ctx: FlowContext, errors: string[], fail: (m: string) => void): void {
  const v = getVariable(doc, change.variableId);
  const t = change.value ? operandType(doc, change.value, scope, ctx, errors) : undefined;
  if (!v) return fail("the variable to update does not exist");
  if (change.op === "set") {
    if (!change.value) fail(`set "${v.name}" needs a value`);
    else if (t && !assignable(v.type, t)) fail(`cannot set ${v.type} "${v.name}" to a ${t}`);
  } else if (change.op === "increment" || change.op === "decrement") {
    if (!numeric(v.type)) fail(`${change.op} needs a number variable, but "${v.name}" is ${v.type}`);
    else if (t && !assignable(v.type, t)) fail(`cannot ${change.op} ${v.type} "${v.name}" by a ${t}`);
  } else if (change.op === "toggle") {
    if (v.type !== "bool") fail(`toggle needs a yes/no variable, but "${v.name}" is ${v.type}`);
    if (change.value) fail("toggle takes no value");
  } else if (change.value) fail("reset takes no value");
}

/** Checks the JSON-path → variable mappings of an HTTP or endpoint response. */
function checkResponseBindings(doc: ProjectDocument, bindings: readonly ResponseBinding[] | undefined, fail: (m: string) => void): void {
  for (const [i, binding] of (bindings ?? []).entries()) {
    if (!jsonPathSchema.safeParse(binding.path).success) fail(`result ${i + 1}: use a path like data.items or user.name`);
    if (!getVariable(doc, binding.variableId)) fail(`result ${i + 1}: the variable to fill does not exist`);
  }
}

function checkSteps(doc: ProjectDocument, steps: readonly Step[], outer: Scope, ctx: FlowContext, errors: string[]): boolean {
  const scope: Scope = { outputs: new Map(outer.outputs) };
  let terminated = false;
  steps.forEach((step, i) => {
    const at = `step ${i + 1}`;
    const fail = (message: string) => errors.push(`${at}: ${message}`);
    if (terminated) fail("unreachable: an earlier step terminates the flow");
    const sub = (child: readonly Step[]) => {
      const inner: string[] = [];
      const ended = checkSteps(doc, child, scope, ctx, inner);
      inner.forEach((m) => errors.push(`${at} › ${m}`));
      return ended;
    };
    switch (step.type) {
      case "update": {
        if (!getVariable(doc, step.variableId)) break;
        checkUpdate(doc, step, scope, ctx, errors, fail);
        break;
      }
      case "setMany": {
        for (const change of step.changes) checkUpdate(doc, change, scope, ctx, errors, fail);
        break;
      }
      case "call": {
        (step.args ?? []).forEach((a) => operandType(doc, a, scope, ctx, errors));
        if (step.onError && !step.await) fail("an error branch needs the call to be awaited");
        if (step.output) {
          const name = step.output.name;
          const bad = functionNameError(name);
          if (bad) fail(`output name "${name}": ${bad}`);
          else if (RESERVED_OUTPUT_NAMES.has(name)) fail(`"${name}" is reserved in generated flows`);
          else if (scope.outputs.has(name)) fail(`output "${name}" is already defined`);
        }
        if (step.onError) sub(step.onError);
        if (step.output && !functionNameError(step.output.name)) scope.outputs.set(step.output.name, step.output.type);
        break;
      }
      case "validateForm": {
        if ("componentId" in ctx.owner) fail("Validate form only works on a screen (a component has no form of its own)");
        const a = sub(step.then);
        const b = step.else ? sub(step.else) : false;
        if (a && b) terminated = true;
        break;
      }
      case "dialog": {
        const a = sub(step.then);
        const b = step.else ? sub(step.else) : false;
        if (a && b) terminated = true;
        break;
      }
      case "http": {
        const url = operandType(doc, step.url, scope, ctx, errors);
        if (url && url !== "string") fail(`the URL must be text, but it is a ${url}`);
        if (step.body) {
          operandType(doc, step.body, scope, ctx, errors);
          if (step.method === "GET") fail("a GET request has no body");
        }
        checkResponseBindings(doc, step.result, fail);
        const names = [step.output?.name, step.status?.name].filter((n): n is string => n !== undefined);
        names.forEach((name, i) => {
          const bad = functionNameError(name);
          if (bad) fail(`output name "${name}": ${bad}`);
          else if (RESERVED_OUTPUT_NAMES.has(name)) fail(`"${name}" is reserved in generated flows`);
          else if (scope.outputs.has(name) || names.indexOf(name) !== i) fail(`output "${name}" is already defined`);
        });
        if (step.onError) sub(step.onError);
        if (step.output && !functionNameError(step.output.name)) scope.outputs.set(step.output.name, "string");
        if (step.status && !functionNameError(step.status.name)) scope.outputs.set(step.status.name, "int");
        break;
      }
      case "endpoint": {
        const connection = getConnection(doc, step.connectionId);
        const endpoint = getEndpoint(doc, step.connectionId, step.endpointId);
        if (!connection) fail("the connection does not exist");
        else if (!endpoint) fail(`the connection "${connection.name}" has no such endpoint`);
        else {
          for (const input of endpoint.inputs) {
            const arg = step.args[input.name];
            if (!arg) {
              fail(`"${input.name}" needs a value`);
              continue;
            }
            const t = operandType(doc, arg, scope, ctx, errors);
            const wants: Record<EndpointInputType, (t: StateVariableType) => boolean> = { string: () => true, number: numeric, bool: (x) => x === "bool" };
            if (t && !wants[input.type](t)) fail(`"${input.name}" must be ${input.type === "bool" ? "yes/no" : input.type}, but it is a ${t}`);
          }
          for (const name of Object.keys(step.args)) if (!endpoint.inputs.some((i) => i.name === name)) fail(`"${name}" is not an input of ${endpoint.name}`);
        }
        checkResponseBindings(doc, step.result, fail);
        const names = [step.output?.name, step.status?.name].filter((n): n is string => n !== undefined);
        names.forEach((name, i) => {
          const bad = functionNameError(name);
          if (bad) fail(`output name "${name}": ${bad}`);
          else if (RESERVED_OUTPUT_NAMES.has(name)) fail(`"${name}" is reserved in generated flows`);
          else if (scope.outputs.has(name) || names.indexOf(name) !== i) fail(`output "${name}" is already defined`);
        });
        if (step.onError) sub(step.onError);
        if (step.output && !functionNameError(step.output.name)) scope.outputs.set(step.output.name, "string");
        if (step.status && !functionNameError(step.status.name)) scope.outputs.set(step.status.name, "int");
        break;
      }
      case "firebaseAuth": {
        if (!firebaseConnection(doc)) fail("add a Firebase connection in the Logic tab first");
        if (step.op !== "signOut") {
          const text = (label: string, operand: Operand | undefined) => {
            if (!operand) return fail(`${step.op} needs a ${label}`);
            const t = operandType(doc, operand, scope, ctx, errors);
            if (t && t !== "string") fail(`the ${label} must be text, but it is a ${t}`);
          };
          text("email", step.email);
          text("password", step.password);
        }
        if (step.onError) sub(step.onError);
        break;
      }
      case "firestore": {
        if (!firebaseConnection(doc)) fail("add a Firebase connection in the Logic tab first");
        if (!step.collection.trim()) fail("collection is required");
        if (step.op === "get" && !step.variableId) fail("a Firestore read needs a target variable");
        if ((step.op === "add" || step.op === "set") && !step.data) fail(`${step.op} needs a JSON data value`);
        if (step.onError) sub(step.onError);
        break;
      }
      case "supabaseAuth": {
        if (!supabaseConnection(doc)) fail("add a Supabase connection in the Logic tab first");
        const text = (label: string, operand: Operand | undefined) => {
          if (!operand) return fail(`${step.op}: the ${label} needs a value`);
          const t = operandType(doc, operand, scope, ctx, errors);
          if (t && t !== "string") fail(`the ${label} must be text, but it is a ${t}`);
        };
        const needs: Record<string, ("email" | "password" | "provider" | "data")[]> = { signUp: ["email", "password"], signIn: ["email", "password"], magicLink: ["email"], resetPassword: ["email"], oauth: ["provider"], updateUser: ["data"], signOut: [] };
        const wanted = needs[step.op] ?? [];
        for (const field of ["email", "password", "provider", "data"] as const) {
          if (!wanted.includes(field) && step[field] !== undefined) fail(`${step.op} takes no ${field}`);
        }
        if (wanted.includes("email")) text("email", step.email);
        if (wanted.includes("password")) text("password", step.password);
        if (wanted.includes("data")) text("user data (JSON text)", step.data);
        if (wanted.includes("provider") && !step.provider) fail("oauth needs a provider");
        if (step.onError) sub(step.onError);
        break;
      }
      case "supabaseTable": {
        if (!supabaseConnection(doc)) fail("add a Supabase connection in the Logic tab first");
        const tableBad = supabaseNameError(step.table);
        if (tableBad) fail(`table: ${tableBad}`);
        checkSupabaseFilters(doc, step.filters, scope, ctx, errors, fail, false);
        checkSupabaseOrder(step.order, fail);
        if (step.op === "insert" && step.filters.length > 0) fail("insert takes no filters");
        if (step.op === "upsert" && step.filters.length > 0) fail("upsert takes no filters: it matches rows by its conflict column");
        if ((step.op === "update" || step.op === "delete") && step.filters.length === 0) fail(`${step.op} needs at least one filter, so it never touches the whole table`);
        if (step.op === "select" || step.op === "delete") {
          if (step.data) fail(`${step.op} takes no data`);
        } else if (!step.data) fail(`${step.op} needs the data to write (JSON text)`);
        else {
          const t = operandType(doc, step.data, scope, ctx, errors);
          if (t && t !== "string") fail(`the data must be JSON text, but it is a ${t}`);
        }
        if (step.op !== "select") {
          for (const key of ["columns", "order", "limit", "offset", "single"] as const) if (step[key] !== undefined) fail(`${step.op} takes no ${key}`);
        } else if (step.columns !== undefined && !SUPABASE_COLUMNS.test(step.columns)) fail(`columns "${step.columns}" is not a column list (e.g. id,title,author(name))`);
        if (step.op === "upsert") {
          if (step.onConflict !== undefined) {
            for (const column of step.onConflict.split(",").map((c) => c.trim())) {
              const bad = supabaseNameError(column);
              if (bad) fail(`conflict column: ${bad}`);
            }
          }
        } else if (step.onConflict !== undefined) fail(`${step.op} takes no conflict column`);
        if (step.op === "select") {
          const target = step.variableId ? getVariable(doc, step.variableId) : undefined;
          if (!step.variableId) fail("select needs a JSON variable to put the rows in");
          else if (!target) fail("the variable to fill does not exist");
          else if (target.type !== "json") fail(`"${target.name}" is ${target.type}, not a JSON variable`);
        } else if (step.variableId) fail(`${step.op} takes no variable`);
        if (step.onError) sub(step.onError);
        break;
      }
      case "supabaseRpc":
      case "supabaseFunction": {
        if (!supabaseConnection(doc)) fail("add a Supabase connection in the Logic tab first");
        const nameBad = step.type === "supabaseRpc" ? supabaseNameError(step.name) : SUPABASE_FUNCTION_NAME.test(step.name) ? null : `"${step.name}" is not an Edge Function name (letters, digits, - and _)`;
        if (nameBad) fail(`name: ${nameBad}`);
        const payload = step.type === "supabaseRpc" ? step.args : step.body;
        if (payload) {
          const t = operandType(doc, payload, scope, ctx, errors);
          if (t && t !== "string") fail(`the ${step.type === "supabaseRpc" ? "arguments" : "body"} must be JSON text, but it is a ${t}`);
        }
        checkJsonTarget(doc, step.variableId, fail);
        if (step.onError) sub(step.onError);
        break;
      }
      case "supabaseStorage": {
        if (!supabaseConnection(doc)) fail("add a Supabase connection in the Logic tab first");
        if (!SUPABASE_BUCKET.test(step.bucket)) fail(`bucket "${step.bucket}" is not a bucket name (letters, digits, . - _)`);
        const t = operandType(doc, step.path, scope, ctx, errors);
        if (t && t !== "string") fail(`the path must be text, but it is a ${t}`);
        if (step.op === "remove") {
          if (step.into) fail("remove takes no variable");
          if (step.seconds !== undefined) fail("remove takes no expiry");
        } else {
          const target = step.into ? getVariable(doc, step.into) : undefined;
          if (!step.into) fail("choose the text variable that receives the URL");
          else if (!target) fail("the variable to fill does not exist");
          else if (target.type !== "string") fail(`"${target.name}" is ${target.type}: the URL needs a text variable`);
          if (step.op === "publicUrl" && step.seconds !== undefined) fail("a public URL has no expiry");
        }
        if (step.onError) sub(step.onError);
        break;
      }
      case "supabaseUser": {
        if (!supabaseConnection(doc)) fail("add a Supabase connection in the Logic tab first");
        const targets: [string, string | undefined, "string" | "bool"][] = [["id", step.idInto, "string"], ["email", step.emailInto, "string"], ["signed in", step.signedInInto, "bool"]];
        if (targets.every(([, id]) => !id)) fail("choose at least one variable to fill");
        for (const [label, id, type] of targets) {
          if (!id) continue;
          const v = getVariable(doc, id);
          if (!v) fail(`the ${label} variable does not exist`);
          else if (v.type !== type) fail(`"${v.name}" is ${v.type}: ${label} needs a ${type === "bool" ? "yes/no" : "text"} variable`);
        }
        break;
      }
      case "supabaseStream": {
        if (!supabaseConnection(doc)) fail("add a Supabase connection in the Logic tab first");
        if (!SUPABASE_KEY.test(step.key)) fail(`stream name "${step.key}" is not valid (letters, digits, - and _)`);
        const tableBad = supabaseNameError(step.table);
        if (tableBad) fail(`table: ${tableBad}`);
        const pkBad = supabaseNameError(step.primaryKey);
        if (pkBad) fail(`primary key: ${pkBad}`);
        checkSupabaseFilters(doc, step.filters, scope, ctx, errors, fail, true);
        checkSupabaseOrder(step.order, fail);
        if (!step.variableId) fail("choose the JSON variable that holds the rows");
        else checkJsonTarget(doc, step.variableId, fail);
        break;
      }
      case "supabaseStreamStop": {
        if (!SUPABASE_KEY.test(step.key)) fail(`stream name "${step.key}" is not valid (letters, digits, - and _)`);
        break;
      }
      case "parseJson": {
        const t = operandType(doc, step.source, scope, ctx, errors);
        if (t && t !== "string") fail(`the source must be text, but it is a ${t}`);
        const target = getVariable(doc, step.variableId);
        if (!target) fail("the variable to fill does not exist");
        else if (target.type !== "json") fail(`"${target.name}" is ${target.type}, not a JSON variable`);
        if (step.onError) sub(step.onError);
        break;
      }
      case "jsonGet": {
        const from = getVariable(doc, step.variableId);
        const into = getVariable(doc, step.into);
        if (!from) fail("the JSON variable does not exist");
        else if (from.type !== "json") fail(`"${from.name}" is ${from.type}, not a JSON variable`);
        if (!into) fail("the variable to fill does not exist");
        else if (into.type === "json") fail(`"${into.name}" is a JSON variable; Get from JSON fills a text, number or yes/no variable`);
        break;
      }
      case "storage": {
        const v = step.variableId ? getVariable(doc, step.variableId) : undefined;
        if (step.value) operandType(doc, step.value, scope, ctx, errors);
        if (step.op === "save") {
          if (!step.value) fail("save needs a value");
          if (step.variableId) fail("save takes no variable");
        } else if (step.op === "load") {
          if (!step.variableId) fail("load needs a variable to put the value in");
          else if (!v) fail("load: the variable does not exist");
          else if (v.type === "json") fail(`"${v.name}" is a JSON variable; storage loads text, numbers and yes/no values`);
          if (step.value) fail("load takes no value");
        } else if (step.value || step.variableId) fail("remove takes only a key");
        break;
      }
      case "openUrl": {
        const t = operandType(doc, step.url, scope, ctx, errors);
        if (t && t !== "string") fail(`the URL must be text, but it is a ${t}`);
        break;
      }
      case "copy":
      case "share":
        operandType(doc, step.text, scope, ctx, errors);
        break;
      case "if":
      case "elseIf": {
        checkCondition(doc, step.condition, scope, ctx, errors);
        const a = sub(step.then);
        const b = step.else ? sub(step.else) : false;
        if (a && b) terminated = true;
        break;
      }
      case "forEach": {
        const list = getVariable(doc, step.listVariableId);
        const item = getVariable(doc, step.itemVariableId);
        if (!list) fail("the list variable does not exist");
        else if (list.type !== "json") fail(`"${list.name}" is ${list.type}, not a JSON variable`);
        if (!item) fail("the item variable does not exist");
        else if (item.type !== "json") fail(`"${item.name}" is ${item.type}, not a JSON variable`);
        if (step.listVariableId === step.itemVariableId) fail("the item must go into a different JSON variable than the list");
        const index = step.indexVariableId ? getVariable(doc, step.indexVariableId) : undefined;
        if (step.indexVariableId && !index) fail("the index variable does not exist");
        else if (index && index.type !== "int") fail(`"${index.name}" is ${index.type}: the index needs a whole-number variable`);
        sub(step.body);
        break;
      }
      case "log": {
        operandType(doc, step.message, scope, ctx, errors);
        break;
      }
      case "streamListen": {
        const connection = getConnection(doc, step.connectionId);
        const endpoint = getEndpoint(doc, step.connectionId, step.endpointId);
        if (!connection) fail("the connection does not exist");
        else if (!endpoint) fail("the connection has no such endpoint");
        else if (connection.kind !== "websocket" && connection.kind !== "sse") fail(`a stream needs a WebSocket or SSE connection, but "${connection.name}" is ${connection.kind ?? "REST"}`);
        const v = getVariable(doc, step.variableId);
        if (!v) fail("the stream variable does not exist");
        else if (v.type !== "string") fail(`"${v.name}" is ${v.type}: a stream needs a text variable`);
        break;
      }
      case "streamStop":
        break;
      case "cacheSet":
        operandType(doc, step.value, scope, ctx, errors);
        break;
      case "cacheGet": {
        const v = getVariable(doc, step.variableId);
        if (!v) fail("the cache variable does not exist");
        else if (v.type !== "string" && v.type !== "json") fail(`"${v.name}" is ${v.type}: a cache value needs text or JSON`);
        break;
      }
      case "setAsync": {
        const status = getVariable(doc, step.statusVariableId);
        if (!status) fail("the status variable does not exist");
        else if (status.type !== "string") fail(`the status variable must be text, but "${status.name}" is ${status.type}`);
        if (step.dataVariableId) {
          const v = getVariable(doc, step.dataVariableId);
          if (!v) fail("the data variable does not exist");
          else if (v.type !== "json") fail(`"${v.name}" is ${v.type}: async data needs a JSON variable`);
        } else if (step.op === "success") fail("success needs a JSON data variable");
        if (step.errorVariableId) {
          const v = getVariable(doc, step.errorVariableId);
          if (!v) fail("the error variable does not exist");
          else if (v.type !== "string") fail(`"${v.name}" is ${v.type}: the error needs a text variable`);
        } else if (step.op === "failure") fail("failure needs a text error variable");
        if (step.data) {
          const t = operandType(doc, step.data, scope, ctx, errors);
          if (t && t !== "string") fail("async data must be JSON text");
        }
        if (step.message) {
          const t = operandType(doc, step.message, scope, ctx, errors);
          if (t && t !== "string") fail("the error message must be text");
        }
        break;
      }
      case "repeat": {
        const t = operandType(doc, step.count, scope, ctx, errors);
        if (t && !numeric(t)) fail(`repeat needs a number, but the count is a ${t}`);
        sub(step.body);
        break;
      }
      case "while":
        checkCondition(doc, step.condition, scope, ctx, errors);
        sub(step.body);
        break;
      case "terminate":
        terminated = true;
        break;
      default:
        break;
    }
  });
  return terminated;
}

/** Semantic problems of one flow (types, outputs in scope, event value, unreachable steps); empty when fine. */
export function flowErrors(doc: ProjectDocument, flow: AnyFlow, ctx: FlowContext): string[] {
  const structure = flowStructure(flow);
  const errors: string[] = [...structure.errors];
  checkSteps(doc, structure.steps, { outputs: new Map() }, ctx, errors);
  return errors;
}

/** The first flow problem of `node`: its action props get the event value of their callback, instance overrides are not checked for it. */
export function nodeFlowError(doc: ProjectDocument, node: WidgetNode, owner: UseOwner): string | null {
  if (node.type === "Unsupported") return null;
  const props = node.props as Record<string, unknown>;
  for (const [key, value] of Object.entries(props)) {
    const flows = isFlow(value) ? [value] : key === "overrides" ? findFlows(value) : [];
    const event = isFlow(value) ? (eventValueType(node.type, key) ?? "none") : "unknown";
    for (const flow of flows) {
      const error = flowErrors(doc, flow, { owner, event })[0];
      if (error) return `${node.type}.${key}: ${error}`;
    }
  }
  return null;
}

export function subtreeFlowError(doc: ProjectDocument, node: WidgetNode, owner: UseOwner): string | null {
  const own = nodeFlowError(doc, node, owner);
  if (own) return own;
  for (const child of node.children) {
    const error = subtreeFlowError(doc, child, owner);
    if (error) return error;
  }
  return null;
}

/** Problems of the flows in a screen scaffold (no event value there). */
export function scaffoldFlowError(doc: ProjectDocument, scaffold: unknown, owner: UseOwner): string | null {
  for (const flow of findFlows(scaffold)) {
    const error = flowErrors(doc, flow, { owner, event: "none" })[0];
    if (error) return `scaffold: ${error}`;
  }
  return null;
}

/** Steps an `onDispose` flow may use: they run synchronously and need neither a `BuildContext` nor an awaited result. */
const DISPOSE_STEPS: ReadonlySet<string> = new Set(["update", "setMany", "call", "if", "elseIf", "repeat", "while", "terminate", "haptic", "jsonGet", "log", "supabaseStreamStop", "streamStop"]);

/**
 * `State.dispose()` cannot look anything up through `context` and cannot await: an `onDispose` flow may only use
 * steps that are plain state updates and function calls (no navigation, snackbar, dialog, wait, storage, network).
 */
export function disposeFlowError(flow: AnyFlow): string | null {
  const walk = (steps: Step[]): string | null => {
    for (const step of steps) {
      if (!DISPOSE_STEPS.has(step.type)) return `a "${step.type}" step cannot run when a screen is disposed (no BuildContext, no waiting); use updates, function calls and conditions`;
      const nested = step as unknown as Record<string, unknown>;
      for (const key of ["then", "else", "body", "onError"]) {
        const inner = nested[key];
        if (Array.isArray(inner)) {
          const found = walk(inner as Step[]);
          if (found) return found;
        }
      }
    }
    return null;
  };
  return walk(flowStructure(flow).steps);
}
