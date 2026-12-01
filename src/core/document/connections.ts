import { z } from "zod";
import { HTTP_METHODS, type HttpMethod } from "./flow-model";
import { functionNameError, functionNameSchema } from "./names";
import type { ProjectDocument } from "./types";

/**
 * A REST backend: a base URL, default headers and named endpoints. Secret headers (tokens) keep NO value in the project:
 * the generated app reads them from `--dart-define` (see `secretHeaders`).
 */
export type ConnectionHeader = { name: string; value?: string; secret?: boolean };
export const ENDPOINT_INPUT_TYPES = ["string", "number", "bool"] as const;
export type EndpointInputType = (typeof ENDPOINT_INPUT_TYPES)[number];
export type EndpointInput = { name: string; type: EndpointInputType };
/** Path `{name}`s are replaced by the input; the other inputs go to the query (GET, DELETE) or to a JSON body (POST, PUT, PATCH). */
export type EndpointDefinition = { id: string; name: string; method: HttpMethod; path: string; inputs: EndpointInput[]; /** GraphQL operation text (a query, mutation or subscription body). */ query?: string; /** JSON text returned by the generated client in preview only; never exported to a real app. */ mockBody?: string };
/**
 * `kind` unset = REST. `"supabase"`: `baseUrl` is the (public) project URL, there are no headers or endpoints, and the anon key is a secret
 * read from `--dart-define` (see `supabaseEnvKey`); the project has at most one.
 */
export const CONNECTION_KINDS = ["rest", "supabase", "firebase", "graphql", "websocket", "sse"] as const;
export type ConnectionKind = (typeof CONNECTION_KINDS)[number];
export type ConnectionDefinition = { id: string; name: string; kind?: "supabase" | "firebase" | "graphql" | "websocket" | "sse"; baseUrl: string; headers: ConnectionHeader[]; endpoints: EndpointDefinition[] };

export const CONNECTION_LIMIT = 10;
export const HEADER_LIMIT = 10;
export const ENDPOINT_LIMIT = 50;
export const INPUT_LIMIT = 12;

const RESERVED_ENDPOINT_NAMES = ["toString", "hashCode", "runtimeType", "noSuchMethod"];
const HEADER_NAME = /^[A-Za-z][A-Za-z0-9-]{0,39}$/;
const BASE_URL = /^(?:https?|wss?):\/\/[^\s?#$'"\\]+$/;
const PATH = /^\/[A-Za-z0-9._~\-/{}:]*$/;
const PLACEHOLDER = /\{([^{}]*)\}/g;

export const baseUrlError = (url: string): string | null => (url.length <= 300 && BASE_URL.test(url) ? null : "Use an http(s) or ws(s) address without query, e.g. https://api.example.com/v1");
export const headerNameError = (name: string): string | null => (HEADER_NAME.test(name) ? null : `"${name}" is not a header name (letters, digits and dashes)`);
/** The `{name}` placeholders of a path, in order. */
export const pathParams = (path: string): string[] => [...path.matchAll(PLACEHOLDER)].map((m) => m[1]);
export function pathError(path: string): string | null {
  if (path.length > 200 || !PATH.test(path)) return "Start with / and use letters, digits and . _ ~ - / : {param}";
  if (path.replace(PLACEHOLDER, "").includes("{") || path.replace(PLACEHOLDER, "").includes("}")) return "Unbalanced { } in the path";
  return null;
}

const headerSchema = z.strictObject({ name: z.string(), value: z.string().max(500).optional(), secret: z.boolean().optional() });
const inputSchema = z.strictObject({ name: functionNameSchema, type: z.enum(ENDPOINT_INPUT_TYPES) });
const endpointSchema = z.strictObject({ id: z.string().min(1), name: functionNameSchema, method: z.enum(HTTP_METHODS), path: z.string(), inputs: z.array(inputSchema).max(INPUT_LIMIT), mockBody: z.string().max(20_000).optional(), query: z.string().max(20_000).optional() });
export const connectionSchema = z.strictObject({
  id: z.string().min(1),
  name: functionNameSchema,
  kind: z.enum(CONNECTION_KINDS.filter((k) => k !== "rest") as unknown as ["supabase", "firebase", "graphql", "websocket", "sse"]).optional(),
  baseUrl: z.string(),
  headers: z.array(headerSchema).max(HEADER_LIMIT),
  endpoints: z.array(endpointSchema).max(ENDPOINT_LIMIT),
});
export const connectionsSchema = z.array(connectionSchema).max(CONNECTION_LIMIT);

export const connectionsOf = (doc: ProjectDocument): ConnectionDefinition[] => doc.connections ?? [];
export const getConnection = (doc: ProjectDocument, id: string): ConnectionDefinition | undefined => connectionsOf(doc).find((c) => c.id === id);
export const getEndpoint = (doc: ProjectDocument, connectionId: string, endpointId: string): EndpointDefinition | undefined => getConnection(doc, connectionId)?.endpoints.find((e) => e.id === endpointId);

/** `X-Api-Key` → `XApiKey` */
const headerWord = (name: string): string => name.split("-").map((w) => (w ? w[0].toUpperCase() + w.slice(1) : "")).join("");
/** The `--dart-define` key (`API_AUTHORIZATION`) and the `Env` field (`apiAuthorization`) of a secret header. */
export const headerEnvKey = (connection: ConnectionDefinition, header: ConnectionHeader): string => `${connection.name.replace(/([a-z0-9])([A-Z])/g, "$1_$2")}_${header.name.replace(/-/g, "_")}`.toUpperCase();
export const headerEnvField = (connection: ConnectionDefinition, header: ConnectionHeader): string => `${connection.name}${headerWord(header.name)}`;

/** The project's Supabase connection, if it has one. */
export const supabaseConnection = (doc: ProjectDocument): ConnectionDefinition | undefined => connectionsOf(doc).find((c) => c.kind === "supabase");
/** The project's Firebase connection (config comes from `--dart-define`s, never from the project file). */
export const firebaseConnection = (doc: ProjectDocument): ConnectionDefinition | undefined => connectionsOf(doc).find((c) => c.kind === "firebase");
const snakeUpper = (name: string): string => name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase();
/** The `--dart-define` key (`SUPABASE_ANON_KEY`) and the `Env` field (`supabaseAnonKey`) of the anon key of a Supabase connection. */
export const supabaseEnvKey = (connection: ConnectionDefinition): string => `${snakeUpper(connection.name)}_ANON_KEY`;
export const supabaseEnvField = (connection: ConnectionDefinition): string => `${connection.name}AnonKey`;

export type SecretHeader = { key: string; field: string; connection: string; header: string };
export const secretHeaders = (doc: ProjectDocument): SecretHeader[] =>
  connectionsOf(doc).flatMap((c) => c.headers.filter((h) => h.secret).map((h) => ({ key: headerEnvKey(c, h), field: headerEnvField(c, h), connection: c.name, header: h.name })));

/** Every secret the generated app reads from `--dart-define`: secret headers of REST connections and the anon key of the Supabase one. */
export type ConnectionSecret = { key: string; field: string; connection: string; label: string };
export function connectionSecrets(doc: ProjectDocument): ConnectionSecret[] {
  const out: ConnectionSecret[] = secretHeaders(doc).map((s) => ({ key: s.key, field: s.field, connection: s.connection, label: s.header }));
  for (const c of connectionsOf(doc)) if (c.kind === "supabase") out.push({ key: supabaseEnvKey(c), field: supabaseEnvField(c), connection: c.name, label: "anon key" });
  return out;
}

/** Why this connection (alone) is not valid, or `null`. Names are checked for uniqueness in `connectionProblems`. */
export function connectionError(c: ConnectionDefinition): string | null {
  const bad = baseUrlError(c.baseUrl);
  if (bad) return `Connection "${c.name}": ${bad}`;
  if (c.kind === "supabase" && (c.headers.length > 0 || c.endpoints.length > 0)) return `Connection "${c.name}": a Supabase connection has no headers or endpoints`;
  if (c.kind === "graphql" && c.endpoints.some((e) => e.query !== undefined && !e.query.trim())) return `Connection "${c.name}": a GraphQL operation cannot be empty`;
  const headers = new Set<string>();
  for (const h of c.headers) {
    const hb = headerNameError(h.name);
    if (hb) return `Connection "${c.name}": ${hb}`;
    if (headers.has(h.name.toLowerCase())) return `Connection "${c.name}": header "${h.name}" is listed twice`;
    headers.add(h.name.toLowerCase());
    if (h.secret && h.value !== undefined) return `Connection "${c.name}": the secret header "${h.name}" must not carry a value`;
    if (!h.secret && h.value === undefined) return `Connection "${c.name}": header "${h.name}" needs a value`;
  }
  const names = new Set<string>();
  for (const e of c.endpoints) {
    if (names.has(e.name)) return `Connection "${c.name}": endpoint "${e.name}" is listed twice`;
    names.add(e.name);
    if (RESERVED_ENDPOINT_NAMES.includes(e.name)) return `Endpoint "${e.name}": this name is taken by every Dart class`;
    const pb = pathError(e.path);
    if (pb) return `Endpoint "${e.name}": ${pb}`;
    if (e.mockBody !== undefined) {
      try {
        JSON.parse(e.mockBody);
      } catch {
        return `Endpoint "${e.name}": the preview response is not valid JSON`;
      }
    }
    const inputs = new Set<string>();
    for (const i of e.inputs) {
      if (inputs.has(i.name)) return `Endpoint "${e.name}": input "${i.name}" is listed twice`;
      inputs.add(i.name);
    }
    const missing = pathParams(e.path).find((p) => !inputs.has(p));
    if (missing !== undefined) return `Endpoint "${e.name}": the path uses {${missing}} but there is no input of that name`;
  }
  return null;
}

/** Every connection problem of the project, for the document invariants. */
export function connectionProblems(doc: ProjectDocument): { path: string; message: string }[] {
  const out: { path: string; message: string }[] = [];
  const names = new Set<string>();
  const ids = new Set<string>();
  connectionsOf(doc).forEach((c, i) => {
    if (names.has(c.name)) out.push({ path: `connections[${i}].name`, message: `connection name "${c.name}" is used twice` });
    names.add(c.name);
    const reserved = functionNameError(c.name);
    if (reserved) out.push({ path: `connections[${i}].name`, message: reserved });
    for (const id of [c.id, ...c.endpoints.map((e) => e.id)]) {
      if (ids.has(id)) out.push({ path: `connections[${i}].id`, message: `duplicate id "${id}"` });
      ids.add(id);
    }
    const bad = connectionError(c);
    if (bad) out.push({ path: `connections[${i}]`, message: bad });
  });
  if (connectionsOf(doc).filter((c) => c.kind === "firebase").length > 1) out.push({ path: "connections", message: "A project has at most one Firebase connection" });
  if (connectionsOf(doc).filter((c) => c.kind === "supabase").length > 1) out.push({ path: "connections", message: "A project has at most one Supabase connection" });
  const keys = new Set<string>();
  for (const s of connectionSecrets(doc)) {
    if (keys.has(s.key)) out.push({ path: "connections", message: `two secrets map to the same key ${s.key}` });
    keys.add(s.key);
  }
  return out;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** Whether an `endpoint` block of the project points at the connection (and at the endpoint, when given). */
export function endpointInUse(doc: ProjectDocument, connectionId: string, endpointId?: string): boolean {
  const scan = (v: unknown): boolean => {
    if (Array.isArray(v)) return v.some(scan);
    if (!isRecord(v)) return false;
    if (v.type === "endpoint" && v.connectionId === connectionId && (endpointId === undefined || v.endpointId === endpointId)) return true;
    return Object.values(v).some(scan);
  };
  return scan(doc.screens) || scan(doc.components) || scan(doc.functions) || scan(doc.routing);
}

/** Whether a Supabase block (sign in/up/out, table operation) of the project needs the Supabase connection. */
/** Whether a Firebase block of the project needs the Firebase connection. */
export function firebaseInUse(doc: ProjectDocument): boolean {
  const scan = (v: unknown): boolean => {
    if (Array.isArray(v)) return v.some(scan);
    if (!isRecord(v)) return false;
    if (v.type === "firebaseAuth" || v.type === "firestore" || v.type === "fcm" || v.type === "analytics") return true;
    return Object.values(v).some(scan);
  };
  return scan(doc.screens) || scan(doc.components) || scan(doc.functions) || scan(doc.routing);
}

export function supabaseInUse(doc: ProjectDocument): boolean {
  const scan = (v: unknown): boolean => {
    if (Array.isArray(v)) return v.some(scan);
    if (!isRecord(v)) return false;
    if (typeof v.type === "string" && v.type.startsWith("supabase")) return true;
    return Object.values(v).some(scan);
  };
  return scan(doc.screens) || scan(doc.components) || scan(doc.functions) || scan(doc.routing);
}
