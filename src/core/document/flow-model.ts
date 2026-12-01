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

/** An extra branch chained from an `if` (or another `elseIf`) `else` port. */
export type ElseIfSpec = { condition: Condition };
/** Iterates a JSON list variable, writing the current item (and an optional index) before running `body`. */
export type ForEachSpec = { listVariableId: string; itemVariableId: string; indexVariableId?: string; max?: number };
/** A batch of variable writes, equivalent to consecutive `update` steps. */
export type SetManySpec = { changes: { variableId: string; op: UpdateOp; value?: Operand }[] };
/** Prints a value to the console while previewing the app. */
export type LogSpec = { message: Operand };
/** Drives an async UI with three existing variables: a text phase, optional JSON data and optional text error. */
export const ASYNC_STATE_OPS = ["start", "success", "failure"] as const;
export type AsyncStateOp = (typeof ASYNC_STATE_OPS)[number];
export type AsyncStateSpec = { statusVariableId: string; dataVariableId?: string; errorVariableId?: string; op: AsyncStateOp; data?: Operand; message?: Operand };
/** Keeps a text variable in sync with a WebSocket or SSE endpoint. */
export type StreamListenSpec = { connectionId: string; endpointId: string; key: string; variableId: string };
export type StreamStopSpec = { key: string };
/** Persists a JSON text value locally (preview/offline). */
export type CacheSetSpec = { key: string; value: Operand };
export type CacheGetSpec = { key: string; variableId: string };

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
/** One JSON-path read from the response body into a state variable (text, number, yes/no or JSON). */
export type ResponseBinding = { variableId: string; path: string };
export type HttpSpec = { method: HttpMethod; url: Operand; body?: Operand; json?: boolean; output?: { name: string }; status?: { name: string }; result?: ResponseBinding[] };

/** A call to a connection's named endpoint: one argument per endpoint input. The response is kept like an HTTP block's. */
export type EndpointSpec = { connectionId: string; endpointId: string; args: Record<string, Operand>; output?: { name: string }; status?: { name: string }; result?: ResponseBinding[] };

export const SUPABASE_AUTH_OPS = ["signUp", "signIn", "signOut", "magicLink", "oauth", "resetPassword", "updateUser"] as const;
export type SupabaseAuthOp = (typeof SUPABASE_AUTH_OPS)[number];
export const SUPABASE_OAUTH_PROVIDERS = ["google", "github", "apple", "facebook", "twitter", "discord", "gitlab", "azure"] as const;
export type SupabaseOAuthProvider = (typeof SUPABASE_OAUTH_PROVIDERS)[number];
export const SUPABASE_TABLE_OPS = ["select", "insert", "update", "upsert", "delete"] as const;
export type SupabaseTableOp = (typeof SUPABASE_TABLE_OPS)[number];
/**
 * Supabase Auth. `signUp`/`signIn` take an email and a password; `magicLink` and `resetPassword` an email; `oauth` a provider;
 * `updateUser` JSON text of the user's metadata; `signOut` nothing. Needs the project's Supabase connection.
 */
export type SupabaseAuthSpec = { op: SupabaseAuthOp; email?: Operand; password?: Operand; provider?: SupabaseOAuthProvider; data?: Operand };
/** How a filter compares a column with its value. `in` takes comma-separated text; `is` a literal `null`, `true` or `false`. */
export const SUPABASE_FILTER_OPS = ["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "in", "is"] as const;
export type SupabaseFilterOp = (typeof SUPABASE_FILTER_OPS)[number];
/** The filters a realtime stream supports. */
export const SUPABASE_STREAM_FILTER_OPS: readonly SupabaseFilterOp[] = ["eq", "neq", "gt", "gte", "lt", "lte", "in"];
/** `column <op> value` (every filter must match); `op` unset = `eq`. */
export type SupabaseFilter = { column: string; value: Operand; op?: SupabaseFilterOp };
export type SupabaseOrder = { column: string; ascending: boolean };
/**
 * A table operation. `select` puts the rows (a JSON list, or one row / null with `single`) in the `json` variable, optionally limited to some
 * `columns` (PostgREST syntax, `id,title,author(name)`), ordered, limited and paged; `insert`, `update` and `upsert` send `data` (JSON text: an
 * object, or a list for insert and upsert); `update` and `delete` need at least one filter so they never touch the whole table.
 */
export type SupabaseTableSpec = {
  op: SupabaseTableOp;
  table: string;
  filters: SupabaseFilter[];
  data?: Operand;
  variableId?: string;
  columns?: string;
  order?: SupabaseOrder[];
  limit?: number;
  offset?: number;
  single?: boolean;
  /** `upsert`: the column(s) that decide whether a row already exists (`id`, or `user_id,day`). */
  onConflict?: string;
};
/** Calls a Postgres function (`rpc`); `args` is JSON text (an object); the result goes into the optional JSON variable. */
export type SupabaseRpcSpec = { name: string; args?: Operand; variableId?: string };
/** Invokes an Edge Function; `body` is JSON text; the response data goes into the optional JSON variable. */
export type SupabaseFunctionSpec = { name: string; body?: Operand; variableId?: string };
export const SUPABASE_STORAGE_OPS = ["publicUrl", "signedUrl", "remove"] as const;
export type SupabaseStorageOp = (typeof SUPABASE_STORAGE_OPS)[number];
/** Storage: the public or a signed URL of a file (into a text variable), or delete files (`path` = comma-separated paths). */
export type SupabaseStorageSpec = { op: SupabaseStorageOp; bucket: string; path: Operand; seconds?: number; into?: string };
/** Reads the current user: any of the three variables that is set is filled (`id` and `email` text, `signedIn` yes/no). */
export type SupabaseUserSpec = { idInto?: string; emailInto?: string; signedInInto?: string };
/** Keeps a JSON variable in step with a table: it holds the rows and updates when they change (Supabase Realtime `.stream()`). */
export type SupabaseStreamSpec = { key: string; table: string; filters: SupabaseFilter[]; order?: SupabaseOrder[]; limit?: number; primaryKey: string; variableId: string };
/** Stops the realtime stream of that `key`. */
export type SupabaseStreamStopSpec = { key: string };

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
/** At most 8 JSON-path reads from a response body; paths are validated by `jsonPathSchema` in `flows.ts`. */
const responseBindings = z.array(z.strictObject({ variableId: z.string().min(1), path: z.string().min(1).max(300) })).max(8);
const httpShape = {
  method: z.enum(HTTP_METHODS),
  url: operandSchema,
  body: operandSchema.optional(),
  json: z.boolean().optional(),
  output: z.strictObject({ name: functionNameSchema }).optional(),
  status: z.strictObject({ name: functionNameSchema }).optional(),
  result: responseBindings.optional(),
};
const endpointShape = {
  connectionId: z.string().min(1),
  endpointId: z.string().min(1),
  args: z.record(z.string(), operandSchema),
  output: httpShape.output,
  status: httpShape.status,
  result: responseBindings.optional(),
};
const SUPABASE_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;
export const supabaseNameError = (name: string): string | null => (SUPABASE_NAME.test(name) ? null : `"${name}" is not a table or column name (letters, digits, _)`);
export const SUPABASE_FILTER_LIMIT = 8;
export const SUPABASE_ORDER_LIMIT = 3;
export const SUPABASE_ROW_LIMIT = 1000;
const fcmShape = {
  op: z.enum(["token", "permission", "subscribe", "unsubscribe"]),
  topic: operandSchema.optional(),
  variableId: z.string().min(1).optional(),
};
const fileStorageShape = {
  op: z.enum(["save", "load", "delete"]),
  filename: operandSchema,
  data: operandSchema.optional(),
  variableId: z.string().min(1).optional(),
};
export type FcmSpec = { op: "token" | "permission" | "subscribe" | "unsubscribe"; topic?: Operand; variableId?: string };
export type FileStorageSpec = { op: "save" | "load" | "delete"; filename: Operand; data?: Operand; variableId?: string };

const analyticsShape = { eventName: z.string().min(1).max(80), params: operandSchema.optional() };
const adMobShape = { format: z.enum(["banner", "interstitial"]), adUnitId: z.string().min(1).max(200) };
const iapShape = { productId: z.string().min(1).max(120), variableId: z.string().min(1).optional() };
export type AnalyticsSpec = { eventName: string; params?: Operand };
export type AdMobSpec = { format: "banner" | "interstitial"; adUnitId: string };
export type IapSpec = { productId: string; variableId?: string };

const localNotificationShape = {
  title: operandSchema,
  body: operandSchema.optional(),
};
const permissionShape = {
  permission: z.enum(["camera", "photos", "location", "notification", "microphone"]),
};
const imagePickerShape = {
  source: z.enum(["gallery", "camera"]),
  variableId: z.string().min(1).optional(),
};
export type LocalNotificationSpec = { title: Operand; body?: Operand };
export type PermissionSpec = { permission: "camera" | "photos" | "location" | "notification" | "microphone" };
export type ImagePickerSpec = { source: "gallery" | "camera"; variableId?: string };

const firebaseAuthShape = {
  op: z.enum(["signIn", "signUp", "signOut"]),
  email: operandSchema.optional(),
  password: operandSchema.optional(),
};
const firestoreShape = {
  op: z.enum(["get", "add", "set", "delete"]),
  collection: z.string().min(1).max(120),
  documentId: operandSchema.optional(),
  data: operandSchema.optional(),
  variableId: z.string().min(1).optional(),
};
export type FirebaseAuthSpec = { op: "signIn" | "signUp" | "signOut"; email?: Operand; password?: Operand };
export type FirestoreSpec = { op: "get" | "add" | "set" | "delete"; collection: string; documentId?: Operand; data?: Operand; variableId?: string };

const supabaseAuthShape = {
  op: z.enum(SUPABASE_AUTH_OPS),
  email: operandSchema.optional(),
  password: operandSchema.optional(),
  provider: z.enum(SUPABASE_OAUTH_PROVIDERS).optional(),
  data: operandSchema.optional(),
};
const supabaseFilters = z.array(z.strictObject({ column: z.string().min(1).max(63), value: operandSchema, op: z.enum(SUPABASE_FILTER_OPS).optional() })).max(SUPABASE_FILTER_LIMIT);
const supabaseOrder = z.array(z.strictObject({ column: z.string().min(1).max(63), ascending: z.boolean() })).max(SUPABASE_ORDER_LIMIT);
const supabaseTableShape = {
  op: z.enum(SUPABASE_TABLE_OPS),
  table: z.string().min(1).max(63),
  filters: supabaseFilters,
  data: operandSchema.optional(),
  variableId: z.string().min(1).optional(),
  columns: z.string().min(1).max(300).optional(),
  order: supabaseOrder.optional(),
  limit: z.number().int().min(1).max(SUPABASE_ROW_LIMIT).optional(),
  offset: z.number().int().min(0).max(1_000_000).optional(),
  single: z.boolean().optional(),
  onConflict: z.string().min(1).max(120).optional(),
};
const supabaseRpcShape = { name: z.string().min(1).max(63), args: operandSchema.optional(), variableId: z.string().min(1).optional() };
const supabaseFunctionShape = { name: z.string().min(1).max(63), body: operandSchema.optional(), variableId: z.string().min(1).optional() };
const supabaseStorageShape = { op: z.enum(SUPABASE_STORAGE_OPS), bucket: z.string().min(1).max(63), path: operandSchema, seconds: z.number().int().min(1).max(31_536_000).optional(), into: z.string().min(1).optional() };
const supabaseUserShape = { idInto: z.string().min(1).optional(), emailInto: z.string().min(1).optional(), signedInInto: z.string().min(1).optional() };
const supabaseStreamShape = {
  key: z.string().min(1).max(63),
  table: z.string().min(1).max(63),
  filters: supabaseFilters,
  order: supabaseOrder.optional(),
  limit: z.number().int().min(1).max(SUPABASE_ROW_LIMIT).optional(),
  primaryKey: z.string().min(1).max(63),
  variableId: z.string().min(1),
};
const supabaseStreamStopShape = { key: z.string().min(1).max(63) };

/** Blocks that run something that can fail and so have an `error` port. */
export const ERROR_PORT_KINDS: readonly string[] = ["http", "endpoint", "fcm", "fileStorage", "analytics", "adMob", "iap", "localNotification", "permission", "imagePicker", "firebaseAuth", "firestore", "supabaseAuth", "supabaseTable", "supabaseRpc", "supabaseFunction", "supabaseStorage", "parseJson"];
export const hasErrorPort = (type: string): boolean => ERROR_PORT_KINDS.includes(type);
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
export const SET_MANY_LIMIT = 8;
const changeShape = z.strictObject({ variableId: z.string().min(1), op: z.enum(UPDATE_OPS), value: operandSchema.optional() });
const setManyShape = { changes: z.array(changeShape).min(1).max(SET_MANY_LIMIT) };
const elseIfShape = { condition: conditionSchema };
const forEachShape = {
  listVariableId: z.string().min(1),
  itemVariableId: z.string().min(1),
  indexVariableId: z.string().min(1).optional(),
  max: z.number().int().min(1).max(FLOW_REPEAT_MAX).optional(),
};
const logShape = { message: operandSchema };
const streamListenShape = { connectionId: z.string().min(1), endpointId: z.string().min(1), key: z.string().min(1).max(63), variableId: z.string().min(1) };
const streamStopShape = { key: z.string().min(1).max(63) };
const cacheSetShape = { key: z.string().min(1).max(120), value: operandSchema };
const cacheGetShape = { key: z.string().min(1).max(120), variableId: z.string().min(1) };
const asyncStateShape = { statusVariableId: z.string().min(1), dataVariableId: z.string().min(1).optional(), errorVariableId: z.string().min(1).optional(), op: z.enum(ASYNC_STATE_OPS), data: operandSchema.optional(), message: operandSchema.optional() };

/* ------------------------------------------------------- structured steps */

/** The structured form a flow is validated and exported as: nested branches (what the graph is converted into). */
export type Step =
  | { type: "navigate"; screenId: string; mode: "push" | "replace"; params?: Record<string, string> }
  | { type: "back" }
  | { type: "update"; variableId: string; op: UpdateOp; value?: Operand }
  | ({ type: "setMany" } & SetManySpec)
  | { type: "call"; name: string; args?: Operand[]; output?: { name: string; type: FlowValueType }; await?: boolean; onError?: Step[] }
  | { type: "if"; condition: Condition; then: Step[]; else?: Step[] }
  | ({ type: "elseIf" } & ElseIfSpec & { then: Step[]; else?: Step[] })
  | ({ type: "forEach" } & ForEachSpec & { body: Step[] })
  | { type: "repeat"; count: Operand; body: Step[] }
  | { type: "while"; condition: Condition; body: Step[] }
  | { type: "snackbar"; message: string }
  | { type: "wait"; ms: number }
  | ({ type: "log" } & LogSpec)
  | ({ type: "setAsync" } & AsyncStateSpec)
  | ({ type: "streamListen" } & StreamListenSpec)
  | ({ type: "streamStop" } & StreamStopSpec)
  | ({ type: "cacheSet" } & CacheSetSpec)
  | ({ type: "cacheGet" } & CacheGetSpec)
  | { type: "terminate" }
  | ({ type: "dialog" } & DialogSpec & { then: Step[]; else?: Step[] })
  /** Runs the screen's field validators; `then` = every field is valid, `else` = at least one is not. */
  | { type: "validateForm"; then: Step[]; else?: Step[] }
  | ({ type: "http" } & HttpSpec & { onError?: Step[] })
  | ({ type: "endpoint" } & EndpointSpec & { onError?: Step[] })
  | ({ type: "fcm" } & FcmSpec & { onError?: Step[] })
  | ({ type: "fileStorage" } & FileStorageSpec & { onError?: Step[] })
  | ({ type: "analytics" } & AnalyticsSpec & { onError?: Step[] })
  | ({ type: "adMob" } & AdMobSpec & { onError?: Step[] })
  | ({ type: "iap" } & IapSpec & { onError?: Step[] })
  | ({ type: "localNotification" } & LocalNotificationSpec & { onError?: Step[] })
  | ({ type: "permission" } & PermissionSpec & { onError?: Step[] })
  | ({ type: "imagePicker" } & ImagePickerSpec & { onError?: Step[] })
  | ({ type: "firebaseAuth" } & FirebaseAuthSpec & { onError?: Step[] })
  | ({ type: "firestore" } & FirestoreSpec & { onError?: Step[] })
  | ({ type: "supabaseAuth" } & SupabaseAuthSpec & { onError?: Step[] })
  | ({ type: "supabaseTable" } & SupabaseTableSpec & { onError?: Step[] })
  | ({ type: "supabaseRpc" } & SupabaseRpcSpec & { onError?: Step[] })
  | ({ type: "supabaseFunction" } & SupabaseFunctionSpec & { onError?: Step[] })
  | ({ type: "supabaseStorage" } & SupabaseStorageSpec & { onError?: Step[] })
  | ({ type: "supabaseUser" } & SupabaseUserSpec)
  | ({ type: "supabaseStream" } & SupabaseStreamSpec)
  | ({ type: "supabaseStreamStop" } & SupabaseStreamStopSpec)
  | ({ type: "parseJson" } & ParseJsonSpec & { onError?: Step[] })
  | LeafBlock;

const stepsArray = (): z.ZodType<Step[]> => z.array(stepSchema).max(FLOW_STEP_LIMIT);
export const stepSchema: z.ZodType<Step> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("navigate"), screenId: z.string().min(1), mode: z.enum(["push", "replace"]), params: z.record(z.string(), z.string()).optional() }),
    z.strictObject({ type: z.literal("back") }),
    z.strictObject({ type: z.literal("update"), variableId: z.string().min(1), op: z.enum(UPDATE_OPS), value: operandSchema.optional() }),
    z.strictObject({ type: z.literal("setMany"), ...setManyShape }),
    z.strictObject({
      type: z.literal("call"),
      name: functionNameSchema,
      args: z.array(operandSchema).max(4).optional(),
      output: z.strictObject({ name: functionNameSchema, type: z.enum(flowValueTypes) }).optional(),
      await: z.boolean().optional(),
      onError: stepsArray().optional(),
    }),
    z.strictObject({ type: z.literal("if"), condition: conditionSchema, then: stepsArray(), else: stepsArray().optional() }),
    z.strictObject({ type: z.literal("elseIf"), ...elseIfShape, then: stepsArray(), else: stepsArray().optional() }),
    z.strictObject({ type: z.literal("forEach"), ...forEachShape, body: stepsArray() }),
    z.strictObject({ type: z.literal("repeat"), count: operandSchema, body: stepsArray() }),
    z.strictObject({ type: z.literal("while"), condition: conditionSchema, body: stepsArray() }),
    z.strictObject({ type: z.literal("snackbar"), message: z.string().min(1).max(500) }),
    z.strictObject({ type: z.literal("wait"), ms: z.number().int().min(1).max(FLOW_WAIT_MAX_MS) }),
    z.strictObject({ type: z.literal("log"), ...logShape }),
    z.strictObject({ type: z.literal("setAsync"), ...asyncStateShape }),
    z.strictObject({ type: z.literal("streamListen"), ...streamListenShape }),
    z.strictObject({ type: z.literal("streamStop"), ...streamStopShape }),
    z.strictObject({ type: z.literal("cacheSet"), ...cacheSetShape }),
    z.strictObject({ type: z.literal("cacheGet"), ...cacheGetShape }),
    z.strictObject({ type: z.literal("terminate") }),
    z.strictObject({ type: z.literal("dialog"), ...dialogShape, then: stepsArray(), else: stepsArray().optional() }),
    z.strictObject({ type: z.literal("validateForm"), then: stepsArray(), else: stepsArray().optional() }),
    z.strictObject({ type: z.literal("http"), ...httpShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("endpoint"), ...endpointShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("fcm"), ...fcmShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("fileStorage"), ...fileStorageShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("analytics"), ...analyticsShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("adMob"), ...adMobShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("iap"), ...iapShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("localNotification"), ...localNotificationShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("permission"), ...permissionShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("imagePicker"), ...imagePickerShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("firebaseAuth"), ...firebaseAuthShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("firestore"), ...firestoreShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("supabaseAuth"), ...supabaseAuthShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("supabaseTable"), ...supabaseTableShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("supabaseRpc"), ...supabaseRpcShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("supabaseFunction"), ...supabaseFunctionShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("supabaseStorage"), ...supabaseStorageShape, onError: stepsArray().optional() }),
    z.strictObject({ type: z.literal("supabaseUser"), ...supabaseUserShape }),
    z.strictObject({ type: z.literal("supabaseStream"), ...supabaseStreamShape }),
    z.strictObject({ type: z.literal("supabaseStreamStop"), ...supabaseStreamStopShape }),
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
  | ({ type: "setMany" } & SetManySpec)
  | { type: "call"; name: string; args?: Operand[]; output?: { name: string; type: FlowValueType }; await?: boolean }
  | { type: "if"; condition: Condition }
  | ({ type: "elseIf" } & ElseIfSpec)
  | ({ type: "forEach" } & ForEachSpec)
  | { type: "repeat"; count: Operand }
  | { type: "while"; condition: Condition }
  | { type: "snackbar"; message: string }
  | { type: "wait"; ms: number }
  | ({ type: "log" } & LogSpec)
  | ({ type: "setAsync" } & AsyncStateSpec)
  | ({ type: "streamListen" } & StreamListenSpec)
  | ({ type: "streamStop" } & StreamStopSpec)
  | ({ type: "cacheSet" } & CacheSetSpec)
  | ({ type: "cacheGet" } & CacheGetSpec)
  | { type: "terminate" }
  | ({ type: "dialog" } & DialogSpec)
  | { type: "validateForm" }
  | ({ type: "http" } & HttpSpec)
  | ({ type: "endpoint" } & EndpointSpec)
  | ({ type: "fcm" } & FcmSpec)
  | ({ type: "fileStorage" } & FileStorageSpec)
  | ({ type: "analytics" } & AnalyticsSpec)
  | ({ type: "adMob" } & AdMobSpec)
  | ({ type: "iap" } & IapSpec)
  | ({ type: "localNotification" } & LocalNotificationSpec)
  | ({ type: "permission" } & PermissionSpec)
  | ({ type: "imagePicker" } & ImagePickerSpec)
  | ({ type: "firebaseAuth" } & FirebaseAuthSpec)
  | ({ type: "firestore" } & FirestoreSpec)
  | ({ type: "supabaseAuth" } & SupabaseAuthSpec)
  | ({ type: "supabaseTable" } & SupabaseTableSpec)
  | ({ type: "supabaseRpc" } & SupabaseRpcSpec)
  | ({ type: "supabaseFunction" } & SupabaseFunctionSpec)
  | ({ type: "supabaseStorage" } & SupabaseStorageSpec)
  | ({ type: "supabaseUser" } & SupabaseUserSpec)
  | ({ type: "supabaseStream" } & SupabaseStreamSpec)
  | ({ type: "supabaseStreamStop" } & SupabaseStreamStopSpec)
  | ({ type: "parseJson" } & ParseJsonSpec)
  | LeafBlock;
export type NodeKind = NodeBody["type"];

export const nodeBodySchema: z.ZodType<NodeBody> = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("navigate"), screenId: z.string().min(1), mode: z.enum(["push", "replace"]), params: z.record(z.string(), z.string()).optional() }),
  z.strictObject({ type: z.literal("back") }),
  z.strictObject({ type: z.literal("update"), variableId: z.string().min(1), op: z.enum(UPDATE_OPS), value: operandSchema.optional() }),
  z.strictObject({ type: z.literal("setMany"), ...setManyShape }),
  z.strictObject({
    type: z.literal("call"),
    name: functionNameSchema,
    args: z.array(operandSchema).max(4).optional(),
    output: z.strictObject({ name: functionNameSchema, type: z.enum(flowValueTypes) }).optional(),
    await: z.boolean().optional(),
  }),
  z.strictObject({ type: z.literal("if"), condition: conditionSchema }),
  z.strictObject({ type: z.literal("elseIf"), ...elseIfShape }),
  z.strictObject({ type: z.literal("forEach"), ...forEachShape }),
  z.strictObject({ type: z.literal("repeat"), count: operandSchema }),
  z.strictObject({ type: z.literal("while"), condition: conditionSchema }),
  z.strictObject({ type: z.literal("snackbar"), message: z.string().min(1).max(500) }),
  z.strictObject({ type: z.literal("wait"), ms: z.number().int().min(1).max(FLOW_WAIT_MAX_MS) }),
  z.strictObject({ type: z.literal("log"), ...logShape }),
  z.strictObject({ type: z.literal("setAsync"), ...asyncStateShape }),
  z.strictObject({ type: z.literal("streamListen"), ...streamListenShape }),
  z.strictObject({ type: z.literal("streamStop"), ...streamStopShape }),
  z.strictObject({ type: z.literal("cacheSet"), ...cacheSetShape }),
  z.strictObject({ type: z.literal("cacheGet"), ...cacheGetShape }),
  z.strictObject({ type: z.literal("terminate") }),
  z.strictObject({ type: z.literal("dialog"), ...dialogShape }),
  z.strictObject({ type: z.literal("validateForm") }),
  z.strictObject({ type: z.literal("http"), ...httpShape }),
  z.strictObject({ type: z.literal("endpoint"), ...endpointShape }),
  z.strictObject({ type: z.literal("fcm"), ...fcmShape }),
  z.strictObject({ type: z.literal("fileStorage"), ...fileStorageShape }),
  z.strictObject({ type: z.literal("analytics"), ...analyticsShape }),
  z.strictObject({ type: z.literal("adMob"), ...adMobShape }),
  z.strictObject({ type: z.literal("iap"), ...iapShape }),
  z.strictObject({ type: z.literal("localNotification"), ...localNotificationShape }),
  z.strictObject({ type: z.literal("permission"), ...permissionShape }),
  z.strictObject({ type: z.literal("imagePicker"), ...imagePickerShape }),
  z.strictObject({ type: z.literal("firebaseAuth"), ...firebaseAuthShape }),
  z.strictObject({ type: z.literal("firestore"), ...firestoreShape }),
  z.strictObject({ type: z.literal("supabaseAuth"), ...supabaseAuthShape }),
  z.strictObject({ type: z.literal("supabaseTable"), ...supabaseTableShape }),
  z.strictObject({ type: z.literal("supabaseRpc"), ...supabaseRpcShape }),
  z.strictObject({ type: z.literal("supabaseFunction"), ...supabaseFunctionShape }),
  z.strictObject({ type: z.literal("supabaseStorage"), ...supabaseStorageShape }),
  z.strictObject({ type: z.literal("supabaseUser"), ...supabaseUserShape }),
  z.strictObject({ type: z.literal("supabaseStream"), ...supabaseStreamShape }),
  z.strictObject({ type: z.literal("supabaseStreamStop"), ...supabaseStreamStopShape }),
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
    case "elseIf":
    case "dialog":
    case "validateForm":
      return ["then", "else", "next"];
    case "repeat":
    case "while":
    case "forEach":
      return ["body", "next"];
    case "call":
      return body.await ? ["next", "error"] : ["next"];
    default:
      return hasErrorPort(body.type) ? ["next", "error"] : ["next"];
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
    case "if":
    case "elseIf": {
      const els = branch("else");
      return { type: body.type, condition: body.condition, then: branch("then") ?? [], ...(els ? { else: els } : {}) };
    }
    case "forEach":
      return { ...body, body: branch("body") ?? [] };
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
    default: {
      if (!hasErrorPort(body.type)) return body;
      const onError = branch("error");
      return { ...body, ...(onError ? { onError } : {}) } as Step;
    }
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
    case "elseIf":
      return { type: "elseIf", condition: step.condition };
    case "forEach": {
      const { body: _b, ...rest } = step;
      void _b;
      return rest;
    }
    case "repeat":
      return { type: "repeat", count: step.count };
    case "while":
      return { type: "while", condition: step.condition };
    case "call": {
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
    default: {
      if (!hasErrorPort(step.type)) return step as NodeBody;
      const { onError: _drop, ...rest } = step as Step & { onError?: Step[] };
      void _drop;
      return rest as NodeBody;
    }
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
        step.type === "if" || step.type === "elseIf" || step.type === "dialog" || step.type === "validateForm" ? [["then", step.then], ["else", step.else]] : step.type === "repeat" || step.type === "while" || step.type === "forEach" ? [["body", step.body]] : step.type === "call" || hasErrorPort(step.type) ? [["error", (step as { onError?: Step[] }).onError]] : [];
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
