import { getVariable, type ScalarType, type StateVariableType, type UseOwner } from "./state";

import { getConnection, getEndpoint, supabaseConnection, type EndpointInputType } from "./connections";
import { flowStructure, supabaseNameError, type AnyFlow } from "./flow-model";
import { functionNameError, type Condition, type Operand, type Step } from "./values";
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
    if (step.type === "if" || step.type === "dialog" || step.type === "validateForm") {
      walkSteps(step.then, visit);
      walkSteps(step.else ?? [], visit);
    }
    if (step.type === "call" || step.type === "http" || step.type === "endpoint" || step.type === "supabaseAuth" || step.type === "supabaseTable" || step.type === "parseJson") walkSteps(step.onError ?? [], visit);
    if (step.type === "repeat" || step.type === "while") walkSteps(step.body, visit);
  }
}

/** Blocks that always await (the widget may be gone afterwards). */
const ASYNC_BLOCKS: ReadonlySet<string> = new Set(["wait", "dialog", "sheet", "http", "endpoint", "supabaseAuth", "supabaseTable", "storage", "openUrl", "copy", "share"]);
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
        const v = getVariable(doc, step.variableId);
        const t = step.value ? operandType(doc, step.value, scope, ctx, errors) : undefined;
        if (!v) break;
        if (step.op === "set") {
          if (!step.value) fail(`set "${v.name}" needs a value`);
          else if (t && !assignable(v.type, t)) fail(`cannot set ${v.type} "${v.name}" to a ${t}`);
        } else if (step.op === "increment" || step.op === "decrement") {
          if (!numeric(v.type)) fail(`${step.op} needs a number variable, but "${v.name}" is ${v.type}`);
          else if (t && !assignable(v.type, t)) fail(`cannot ${step.op} ${v.type} "${v.name}" by a ${t}`);
        } else if (step.op === "toggle") {
          if (v.type !== "bool") fail(`toggle needs a yes/no variable, but "${v.name}" is ${v.type}`);
          if (step.value) fail("toggle takes no value");
        } else if (step.value) fail("reset takes no value");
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
      case "supabaseAuth": {
        if (!supabaseConnection(doc)) fail("add a Supabase connection in the Logic tab first");
        if (step.op === "signOut") {
          if (step.email || step.password) fail("sign out takes no email or password");
        } else {
          for (const [label, operand] of [["email", step.email], ["password", step.password]] as const) {
            if (!operand) {
              fail(`${step.op}: the ${label} needs a value`);
              continue;
            }
            const t = operandType(doc, operand, scope, ctx, errors);
            if (t && t !== "string") fail(`the ${label} must be text, but it is a ${t}`);
          }
        }
        if (step.onError) sub(step.onError);
        break;
      }
      case "supabaseTable": {
        if (!supabaseConnection(doc)) fail("add a Supabase connection in the Logic tab first");
        const tableBad = supabaseNameError(step.table);
        if (tableBad) fail(`table: ${tableBad}`);
        const seen = new Set<string>();
        for (const f of step.filters) {
          const bad = supabaseNameError(f.column);
          if (bad) fail(`filter: ${bad}`);
          else if (seen.has(f.column)) fail(`the filter column "${f.column}" is listed twice`);
          seen.add(f.column);
          operandType(doc, f.value, scope, ctx, errors);
        }
        if (step.op === "insert" && step.filters.length > 0) fail("insert takes no filters");
        if ((step.op === "update" || step.op === "delete") && step.filters.length === 0) fail(`${step.op} needs at least one filter, so it never touches the whole table`);
        if (step.op === "select" || step.op === "delete") {
          if (step.data) fail(`${step.op} takes no data`);
        } else if (!step.data) fail(`${step.op} needs the data to write (JSON text)`);
        else {
          const t = operandType(doc, step.data, scope, ctx, errors);
          if (t && t !== "string") fail(`the data must be JSON text, but it is a ${t}`);
        }
        if (step.op === "select") {
          const target = step.variableId ? getVariable(doc, step.variableId) : undefined;
          if (!step.variableId) fail("select needs a JSON variable to put the rows in");
          else if (!target) fail("the variable to fill does not exist");
          else if (target.type !== "json") fail(`"${target.name}" is ${target.type}, not a JSON variable`);
        } else if (step.variableId) fail(`${step.op} takes no variable`);
        if (step.onError) sub(step.onError);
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
      case "if": {
        checkCondition(doc, step.condition, scope, ctx, errors);
        const a = sub(step.then);
        const b = step.else ? sub(step.else) : false;
        if (a && b) terminated = true;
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
const DISPOSE_STEPS: ReadonlySet<string> = new Set(["update", "call", "if", "repeat", "while", "terminate", "haptic", "jsonGet"]);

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
