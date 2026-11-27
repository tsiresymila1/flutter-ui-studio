import { z } from "zod";
import { createId } from "./ids";
import { functionNameSchema, jsonPathSchema } from "./names";

/* ------------------------------------------------------------------ limits */

export const FLOW_STEP_LIMIT = 100;
export const FLOW_EDGE_LIMIT = 200;
export const FLOW_WAIT_MAX_MS = 60_000;
export const FLOW_REPEAT_MAX = 1000;
/** `while` loops stop after this many iterations (the generated code carries the same cap). */
export const FLOW_WHILE_MAX = 1000;

const flowValueTypes = ["string", "int", "double", "bool"] as const;
export type FlowValueType = (typeof flowValueTypes)[number];

/* ---------------------------------------------------------------- operands */

/** Where a value comes from: a literal, a state variable, the widget's event value, or the output of an earlier call step. */
export type Operand = { type: "value"; value: string | number | boolean } | { type: "variable"; variableId: string } | { type: "event" } | { type: "output"; name: string };
export const operandSchema: z.ZodType<Operand> = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("value"), value: z.union([z.string(), z.number().finite(), z.boolean()]) }),
  z.strictObject({ type: z.literal("variable"), variableId: z.string().min(1) }),
  z.strictObject({ type: z.literal("event") }),
  z.strictObject({ type: z.literal("output"), name: functionNameSchema }),
]);

export const COMPARE_OPS = ["eq", "ne", "lt", "le", "gt", "ge"] as const;
export type CompareOp = (typeof COMPARE_OPS)[number];
export type Condition =
  | { type: "compare"; left: Operand; op: CompareOp; right: Operand }
  | { type: "and"; items: Condition[] }
  | { type: "or"; items: Condition[] }
  | { type: "not"; item: Condition };
export const conditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("compare"), left: operandSchema, op: z.enum(COMPARE_OPS), right: operandSchema }),
    z.strictObject({ type: z.literal("and"), items: z.array(conditionSchema).min(2).max(10) }),
    z.strictObject({ type: z.literal("or"), items: z.array(conditionSchema).min(2).max(10) }),
    z.strictObject({ type: z.literal("not"), item: conditionSchema }),
  ]),
);

export const UPDATE_OPS = ["set", "increment", "decrement", "toggle", "reset"] as const;
export type UpdateOp = (typeof UPDATE_OPS)[number];

/* -------------------------------------------------- UI, network, device blocks */

export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];
export const HAPTIC_KINDS = ["light", "medium", "heavy", "selection", "vibrate"] as const;
export type HapticKind = (typeof HAPTIC_KINDS)[number];
export const STORAGE_OPS = ["save", "load", "remove"] as const;
export type StorageOp = (typeof STORAGE_OPS)[number];

/** `showDialog`: the dialog's answer picks the branch (`then` = confirmed, `else` = cancelled or dismissed). */
export type DialogSpec = { title: string; message?: string; confirmLabel?: string; cancelLabel?: string };
/** An HTTP call. The response body and status code can be kept under a name for the steps that follow. */
export type HttpSpec = { method: HttpMethod; url: Operand; body?: Operand; json?: boolean; output?: { name: string }; status?: { name: string } };

/** A call to a connection's named endpoint: one argument per endpoint input. The response is kept like an HTTP block's. */
export type EndpointSpec = { connectionId: string; endpointId: string; args: Record<string, Operand>; output?: { name: string }; status?: { name: string } };

export const SUPABASE_AUTH_OPS = ["signUp", "signIn", "signOut"] as const;
export type SupabaseAuthOp = (typeof SUPABASE_AUTH_OPS)[number];
export const SUPABASE_TABLE_OPS = ["select", "insert", "update", "delete"] as const;
export type SupabaseTableOp = (typeof SUPABASE_TABLE_OPS)[number];
/** Supabase Auth with email and password (`signOut` takes none). Needs the project's Supabase connection. */
export type SupabaseAuthSpec = { op: SupabaseAuthOp; email?: Operand; password?: Operand };
/** `column = value` (every filter must match). */
export type SupabaseFilter = { column: string; value: Operand };
/**
 * A table operation. `select` puts the rows (a JSON list) in the `json` variable; `insert` and `update` send `data` (JSON text: an object, or a list for insert);
 * `update` and `delete` need at least one filter so they never touch the whole table.
 */
export type SupabaseTableSpec = { op: SupabaseTableOp; table: string; filters: SupabaseFilter[]; data?: Operand; variableId?: string };

/** Decodes JSON text into a `json` variable; a text that is not JSON takes the error port. */
export type ParseJsonSpec = { source: Operand; variableId: string };

/** Blocks with a single `next` port: they are the same as a step and as a node. */
export type LeafBlock =
  | { type: "sheet"; title?: string; message: string }
  /** `secure`: encrypted device storage (`flutter_secure_storage`, values kept as text); unset = plain `shared_preferences`. */
  | { type: "storage"; op: StorageOp; key: string; value?: Operand; variableId?: string; secure?: boolean }
  | { type: "openUrl"; url: Operand }
  | { type: "copy"; text: Operand }
  | { type: "share"; text: Operand }
  | { type: "haptic"; feedback: HapticKind }
  /** Reads the value at `path` of a `json` variable into a text/number/yes-no variable (kept as it is when the path is missing). */
  | { type: "jsonGet"; variableId: string; path: string; into: string };

const storageKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,39}$/, "letters, digits, _ . - (start with a letter, 40 max)");
const dialogShape = {
  title: z.string().min(1).max(120),
  message: z.string().min(1).max(500).optional(),
  confirmLabel: z.string().min(1).max(30).optional(),
  cancelLabel: z.string().min(1).max(30).optional(),
};
const httpShape = {
  method: z.enum(HTTP_METHODS),
  url: operandSchema,
  body: operandSchema.optional(),
  json: z.boolean().optional(),
  output: z.strictObject({ name: functionNameSchema }).optional(),
  status: z.strictObject({ name: functionNameSchema }).optional(),
};
const endpointShape = {
  connectionId: z.string().min(1),
  endpointId: z.string().min(1),
  args: z.record(z.string(), operandSchema),
  output: httpShape.output,
  status: httpShape.status,
};
const SUPABASE_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;
export const supabaseNameError = (name: string): string | null => (SUPABASE_NAME.test(name) ? null : `"${name}" is not a table or column name (letters, digits, _)`);
export const SUPABASE_FILTER_LIMIT = 8;
const supabaseAuthShape = { op: z.enum(SUPABASE_AUTH_OPS), email: operandSchema.optional(), password: operandSchema.optional() };
const supabaseTableShape = {
  op: z.enum(SUPABASE_TABLE_OPS),
  table: z.string().min(1).max(63),
  filters: z.array(z.strictObject({ column: z.string().min(1).max(63), value: operandSchema })).max(SUPABASE_FILTER_LIMIT),
  data: operandSchema.optional(),
  variableId: z.string().min(1).optional(),
};
/** Schemas of the leaf blocks, shared by steps and nodes. */
const leafSchemas = [
  z.strictObject({ type: z.literal("sheet"), title: z.string().min(1).max(120).optional(), message: z.string().min(1).max(500) }),
  z.strictObject({ type: z.literal("storage"), op: z.enum(STORAGE_OPS), key: storageKey, value: operandSchema.optional(), variableId: z.string().min(1).optional(), secure: z.boolean().optional() }),
  z.strictObject({ type: z.literal("openUrl"), url: operandSchema }),
  z.strictObject({ type: z.literal("copy"), text: operandSchema }),
  z.strictObject({ type: z.literal("share"), text: operandSchema }),
  z.strictObject({ type: z.literal("haptic"), feedback: z.enum(HAPTIC_KINDS) }),
  z.strictObject({ type: z.literal("jsonGet"), variableId: z.string().min(1), path: z.union([z.literal(""), jsonPathSchema]), into: z.string().min(1) }),
] as const;
const parseJsonShape = { source: operandSchema, variableId: z.string().min(1) };

/* ------------------------------------------------------- structured steps */

/** The structured form a flow is validated and exported as: nested branches (what the graph is converted into). */
export type Step =
  | { type: "navigate"; screenId: string; mode: "push" | "replace"; params?: Record<string, string> }
  | { type: "back" }
  | { type: "update"; variableId: string; op: UpdateOp; value?: Operand }
  | { type: "call"; name: string; args?: Operand[]; output?: { name: string; type: FlowValueType }; await?: boolean; onError?: Step[] }
  | { type: "if"; condition: Condition; then: Step[]; else?: Step[] }
  | { type: "repeat"; count: Operand; body: Step[] }
  | { type: "while"; condition: Condition; body: Step[] }
  | { type: "snackbar"; message: string }
  | { type: "wait"; ms: number }
  | { type: "terminate" }
  | ({ type: "dialog" } & DialogSpec & { then: Step[]; else?: Step[] })
  /** Runs the screen's field validators; `then` = every field is valid, `else` = at least one is not. */
  | { type: "validateForm"; then: Step[]; else?: Step[] }
  | ({ type: "http" } & HttpSpec & { onError?: Step[] })
  | ({ type: "endpoint" } & EndpointSpec & { onError?: Step[] })
  | ({ type: "supabaseAuth" } & SupabaseAuthSpec & { onError?: Step[] })
  | ({ type: "supabaseTable" } & SupabaseTableSpec & { onError?: Step[] })
  | ({ type: "parseJson" } & ParseJsonSpec & { onError?: Step[] })
  | LeafBlock;

const stepsArray = (): z.ZodType<Step[]> => z.array(stepSchema).max(FLOW_STEP_LIMIT);
export const stepSchema: z.ZodType<Step> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("navigate"), screenId: z.string().min(1), mode: z.enum(["push", "replace"]), params: z.record(z.string(), z.string()).optional() }),
    z.strictObject({ type: z.literal("back") }),
    z.strictObject({ type: z.literal("update"), variableId: z.string().min(1), op: z.enum(UPDATE_OPS), value: operandSchema.optional() }),
    z.strictObject({
      type: z.literal("call"),
      name: functionNameSchema,
      args: z.array(operandSchema).max(4).optional(),
      output: z.strictObject({ name: functionNameSchema, type: z.enum(flowValueTypes) }).optional(),
      await: z.boolean().optional(),
      onError: stepsArray().optional(),
    }),
    z.strictObject({ type: z.literal("if"), condition: conditionSchema, then: stepsArray(), else: stepsArray().optional() }),
    z.strictObject({ type: z.literal("repeat"), count: operandSchema, body: stepsArray() }),
    z.strictObject({ type: z.literal("while"), condition: conditionSchema, body: stepsArray() }),
    z.strictObject({ type: z.literal("snackbar"), message: z.string().min(1).max(500) }),
    z.strictObject({ type: z.literal("wait"), ms: z.number().int().min(1).max(FLOW_WAIT_MAX_MS) }),
    z.strictObject({ type: z.literal("terminate") }),
    z.strictObject({ type: z.literal("dialog"), ...dialogShape, then: stepsArray(), else: stepsArray().optional() }),
    z.strictObject({ type: z.literal("validateForm"), then: stepsArray(), else: stepsArray().optional() }),
    z.strictObject({ type: z.literal("http"), ...httpShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("endpoint"), ...endpointShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("supabaseAuth"), ...supabaseAuthShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("supabaseTable"), ...supabaseTableShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("parseJson"), ...parseJsonShape, onError: stepsArray().optional() }),
    ...leafSchemas,
  ]),
);

/* ----------------------------------------------------------------- graph */

/** A step without its branches: the branches are links to other nodes. */
export type NodeBody =
  | { type: "navigate"; screenId: string; mode: "push" | "replace"; params?: Record<string, string> }
  | { type: "back" }
  | { type: "update"; variableId: string; op: UpdateOp; value?: Operand }
  | { type: "call"; name: string; args?: Operand[]; output?: { name: string; type: FlowValueType }; await?: boolean }
  | { type: "if"; condition: Condition }
  | { type: "repeat"; count: Operand }
  | { type: "while"; condition: Condition }
  | { type: "snackbar"; message: string }
  | { type: "wait"; ms: number }
  | { type: "terminate" }
  | ({ type: "dialog" } & DialogSpec)
  | { type: "validateForm" }
  | ({ type: "http" } & HttpSpec)
  | ({ type: "endpoint" } & EndpointSpec)
  | ({ type: "supabaseAuth" } & SupabaseAuthSpec)
  | ({ type: "supabaseTable" } & SupabaseTableSpec)
  | ({ type: "parseJson" } & ParseJsonSpec)
  | LeafBlock;
export type NodeKind = NodeBody["type"];

export const nodeBodySchema: z.ZodType<NodeBody> = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("navigate"), screenId: z.string().min(1), mode: z.enum(["push", "replace"]), params: z.record(z.string(), z.string()).optional() }),
  z.strictObject({ type: z.literal("back") }),
  z.strictObject({ type: z.literal("update"), variableId: z.string().min(1), op: z.enum(UPDATE_OPS), value: operandSchema.optional() }),
  z.strictObject({
    type: z.literal("call"),
    name: functionNameSchema,
    args: z.array(operandSchema).max(4).optional(),
    output: z.strictObject({ name: functionNameSchema, type: z.enum(flowValueTypes) }).optional(),
    await: z.boolean().optional(),
  }),
  z.strictObject({ type: z.literal("if"), condition: conditionSchema }),
  z.strictObject({ type: z.literal("repeat"), count: operandSchema }),
  z.strictObject({ type: z.literal("while"), condition: conditionSchema }),
  z.strictObject({ type: z.literal("snackbar"), message: z.string().min(1).max(500) }),
  z.strictObject({ type: z.literal("wait"), ms: z.number().int().min(1).max(FLOW_WAIT_MAX_MS) }),
  z.strictObject({ type: z.literal("terminate") }),
  z.strictObject({ type: z.literal("dialog"), ...dialogShape }),
  z.strictObject({ type: z.literal("validateForm") }),
  z.strictObject({ type: z.literal("http"), ...httpShape }),
  z.strictObject({ type: z.literal("endpoint"), ...endpointShape }),
  z.strictObject({ type: z.literal("supabaseAuth"), ...supabaseAuthShape }),
  z.strictObject({ type: z.literal("supabaseTable"), ...supabaseTableShape }),
  z.strictObject({ type: z.literal("parseJson"), ...parseJsonShape }),
  ...leafSchemas,
]);

export type FlowPort = "next" | "then" | "else" | "body" | "error";
export const FLOW_PORTS = ["next", "then", "else", "body", "error"] as const;
/** The id of the Start node (the event trigger); it has one `next` port. */
export const START = "start";

export type FlowPoint = { x: number; y: number };
export type FlowNode = { id: string; position: FlowPoint; body: NodeBody };
export type FlowEdge = { from: string; port: FlowPort; to: string };
/** A flow as a node graph. Start → … links form chains; `if`/`repeat`/`while`/`call` fork into extra ports. */
/** `name` is the author's label (shown in the editor; the exported method is named after it). */
export type FlowAction = { type: "flow"; name?: string; nodes: FlowNode[]; edges: FlowEdge[]; start?: FlowPoint };
/** The first version of flows: a plain list of steps with nested branches. Still accepted, converted to a graph. */
export type LegacyFlow = { type: "flow"; steps: Step[] };
export type AnyFlow = FlowAction | LegacyFlow;

const pointSchema = z.strictObject({ x: z.number().finite(), y: z.number().finite() });
export const FLOW_NAME_MAX = 60;
const graphFlowSchema = z.strictObject({
  type: z.literal("flow"),
  name: z.string().trim().min(1).max(FLOW_NAME_MAX).optional(),
  nodes: z.array(z.strictObject({ id: z.string().min(1).max(40), position: pointSchema, body: nodeBodySchema })).max(FLOW_STEP_LIMIT),
  edges: z.array(z.strictObject({ from: z.string().min(1), port: z.enum(FLOW_PORTS), to: z.string().min(1) })).max(FLOW_EDGE_LIMIT),
  start: pointSchema.optional(),
});
const legacyFlowSchema = z.strictObject({ type: z.literal("flow"), steps: z.array(stepSchema).min(1).max(FLOW_STEP_LIMIT) });

/** Accepts both forms; the stored/parsed form is always the graph. */
export const flowActionSchema = z.union([graphFlowSchema, legacyFlowSchema.transform((legacy): FlowAction => stepsToFlow(legacy.steps))]) as unknown as z.ZodType<FlowAction, FlowAction | LegacyFlow>;

/** Widgets whose `onChanged`/`onSubmitted` only take a function call or a flow. */
export const isLegacyFlow = (f: AnyFlow): f is LegacyFlow => Array.isArray((f as LegacyFlow).steps);

/* ------------------------------------------------------------------ ports */

/** The ports a node of this kind exposes (`error` only when the call is awaited). */
export function portsOf(body: NodeBody): FlowPort[] {
  switch (body.type) {
    case "terminate":
      return [];
    case "if":
    case "dialog":
    case "validateForm":
      return ["then", "else", "next"];
    case "repeat":
    case "while":
      return ["body", "next"];
    case "call":
      return body.await ? ["next", "error"] : ["next"];
    case "http":
    case "endpoint":
    case "supabaseAuth":
    case "supabaseTable":
    case "parseJson":
      return ["next", "error"];
    default:
      return ["next"];
  }
}

export const nodeOf = (flow: FlowAction, id: string): FlowNode | undefined => flow.nodes.find((n) => n.id === id);
export const edgeFrom = (flow: AnyFlow & FlowAction, from: string, port: FlowPort): FlowEdge | undefined => flow.edges.find((e) => e.from === from && e.port === port);

/* ------------------------------------------------------ graph → structure */

export type FlowStructure = {
  /** The steps reachable from Start, in the nested form validation and export use. */
  steps: Step[];
  /** Nodes not reachable from Start: kept in the document, not exported. */
  orphans: string[];
  /** Structural problems (links to missing nodes, bad ports, two links in, cycles). */
  errors: string[];
};

const withBranches = (body: NodeBody, branch: (port: FlowPort) => Step[] | undefined): Step => {
  switch (body.type) {
    case "if": {
      const els = branch("else");
      return { type: "if", condition: body.condition, then: branch("then") ?? [], ...(els ? { else: els } : {}) };
    }
    case "repeat":
      return { type: "repeat", count: body.count, body: branch("body") ?? [] };
    case "while":
      return { type: "while", condition: body.condition, body: branch("body") ?? [] };
    case "call": {
      const onError = body.await ? branch("error") : undefined;
      return { ...body, ...(onError ? { onError } : {}) };
    }
    case "dialog":
    case "validateForm": {
      const els = branch("else");
      return { ...body, then: branch("then") ?? [], ...(els ? { else: els } : {}) };
    }
    case "http":
    case "endpoint":
    case "supabaseAuth":
    case "supabaseTable":
    case "parseJson": {
      const onError = branch("error");
      return { ...body, ...(onError ? { onError } : {}) };
    }
    default:
      return body;
  }
};

/** Converts a flow (either form) to the structured steps, reporting what the graph breaks. */
export function flowStructure(flow: AnyFlow): FlowStructure {
  if (isLegacyFlow(flow)) return { steps: flow.steps, orphans: [], errors: [] };
  const errors: string[] = [];
  const byId = new Map(flow.nodes.map((n) => [n.id, n] as const));
  if (byId.size !== flow.nodes.length) errors.push("Two nodes share the same id");
  const incoming = new Map<string, number>();
  const out = new Map<string, FlowEdge>();
  for (const e of flow.edges) {
    const source = e.from === START ? undefined : byId.get(e.from);
    if (e.from !== START && !source) errors.push(`A link starts at a node that does not exist (${e.from})`);
    if (!byId.has(e.to)) errors.push(`A link points at a node that does not exist (${e.to})`);
    const valid = e.from === START ? e.port === "next" : source ? portsOf(source.body).includes(e.port) : true;
    if (!valid) errors.push(`${e.from === START ? "Start" : (source?.body.type ?? e.from)} has no "${e.port}" port`);
    const key = `${e.from}:${e.port}`;
    if (out.has(key)) errors.push(`Port "${e.port}" of ${e.from === START ? "Start" : e.from} has more than one link`);
    out.set(key, e);
    incoming.set(e.to, (incoming.get(e.to) ?? 0) + 1);
  }
  for (const [id, count] of incoming) if (count > 1) errors.push(`A node (${byId.get(id)?.body.type ?? id}) has more than one incoming link`);

  const visited = new Set<string>();
  const chain = (from: string, port: FlowPort): Step[] | undefined => {
    const edge = out.get(`${from}:${port}`);
    if (!edge) return undefined;
    const steps: Step[] = [];
    let current: FlowEdge | undefined = edge;
    while (current) {
      const node = byId.get(current.to);
      if (!node) break;
      if (visited.has(node.id)) {
        errors.push("The links form a loop (use a Repeat or While node for loops)");
        break;
      }
      visited.add(node.id);
      steps.push(withBranches(node.body, (p) => chain(node.id, p)));
      current = out.get(`${node.id}:next`);
    }
    return steps;
  };
  const steps = chain(START, "next") ?? [];
  return { steps, orphans: flow.nodes.filter((n) => !visited.has(n.id)).map((n) => n.id), errors: [...new Set(errors)] };
}

/** The structured steps of a flow (graph or legacy). */
export const flowToSteps = (flow: AnyFlow): Step[] => flowStructure(flow).steps;

/* ------------------------------------------------------ structure → graph */

const COL_W = 300;
const ROW_H = 120;

const bodyOf = (step: Step): NodeBody => {
  switch (step.type) {
    case "if":
      return { type: "if", condition: step.condition };
    case "repeat":
      return { type: "repeat", count: step.count };
    case "while":
      return { type: "while", condition: step.condition };
    case "call":
    case "http":
    case "endpoint":
    case "supabaseAuth":
    case "supabaseTable":
    case "parseJson": {
      const { onError: _drop, ...rest } = step;
      void _drop;
      return rest;
    }
    case "dialog":
    case "validateForm": {
      const { then: _t, else: _e, ...rest } = step;
      void _t;
      void _e;
      return rest;
    }
    default:
      return step;
  }
};

/** Migrates nested steps to a graph with a tidy automatic layout (branches side by side, continuation below). */
export function stepsToFlow(steps: readonly Step[]): FlowAction {
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  /** Lays out one chain below `(col, y)`, returns the y after it and the widest column used. */
  const build = (list: readonly Step[], from: string, port: FlowPort, col: number, y: number): { y: number; maxCol: number } => {
    let maxCol = col;
    let parent = from;
    let parentPort = port;
    let cursor = y;
    for (const step of list) {
      const id = createId("node");
      nodes.push({ id, position: { x: col * COL_W, y: cursor }, body: bodyOf(step) });
      edges.push({ from: parent, port: parentPort, to: id });
      cursor += ROW_H;
      const branches: [FlowPort, readonly Step[] | undefined][] =
        step.type === "if" || step.type === "dialog" || step.type === "validateForm" ? [["then", step.then], ["else", step.else]] : step.type === "repeat" || step.type === "while" ? [["body", step.body]] : step.type === "call" || step.type === "http" || step.type === "endpoint" || step.type === "supabaseAuth" || step.type === "supabaseTable" || step.type === "parseJson" ? [["error", step.onError]] : [];
      // Branches go to the right of the chain (first free column), so the straight link down to the continuation stays clear.
      let next = col + 1;
      let bottom = cursor;
      for (const [branchPort, branch] of branches) {
        if (!branch || (branch.length === 0 && branchPort !== "then" && branchPort !== "body")) continue;
        const built = build(branch, id, branchPort, next, cursor);
        bottom = Math.max(bottom, built.y);
        maxCol = Math.max(maxCol, built.maxCol);
        next = built.maxCol + 1;
      }
      cursor = bottom;
      parent = id;
      parentPort = "next";
    }
    return { y: cursor, maxCol };
  };
  build(steps, START, "next", 0, ROW_H);
  return { type: "flow", nodes, edges, start: { x: 0, y: 0 } };
}

/** A new flow with a single node attached to Start. */
export function singleNodeFlow(body: NodeBody): FlowAction {
  const id = createId("node");
  return { type: "flow", nodes: [{ id, position: { x: 0, y: ROW_H }, body }], edges: [{ from: START, port: "next", to: id }], start: { x: 0, y: 0 } };
}
