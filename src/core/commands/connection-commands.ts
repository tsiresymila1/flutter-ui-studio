import { produce } from "immer";
import {
  CONNECTION_LIMIT,
  ENDPOINT_LIMIT,
  connectionProblems,
  connectionsOf,
  createId,
  endpointInUse,
  getConnection,
  supabaseInUse,
  endpointUsages,
  supabaseConnection,
  type ConnectionKind,
  type ConnectionDefinition,
  type ConnectionHeader,
  type EndpointDefinition,
  type HttpMethod,
  type ProjectDocument,
} from "@/core/document";
import { fail, succeed, type CommandResult } from "./result";

/** Applies `edit` to the connections and refuses the result when it is not valid (bad names, URLs, paths, duplicates). */
function change(doc: ProjectDocument, label: string, edit: (list: ConnectionDefinition[]) => void, coalesceKey?: string): CommandResult {
  const next = produce(doc, (d) => {
    const list = d.connections ?? [];
    edit(list);
    if (list.length > 0) d.connections = list;
    else delete d.connections;
  });
  const [problem] = connectionProblems(next);
  return problem ? fail("invalid-props", problem.message) : succeed(next, { label, ...(coalesceKey ? { coalesceKey } : {}) });
}

export function addConnection(doc: ProjectDocument, args: { name: string; baseUrl: string; kind?: ConnectionKind }): CommandResult {
  if (connectionsOf(doc).length >= CONNECTION_LIMIT) return fail("invalid-props", `At most ${CONNECTION_LIMIT} connections`);
  if (args.kind === "supabase" && supabaseConnection(doc)) return fail("invalid-props", "A project has at most one Supabase connection");
  const connection: ConnectionDefinition = { id: createId("connection"), name: args.name.trim(), ...(args.kind && args.kind !== "rest" ? { kind: args.kind } : {}), baseUrl: args.baseUrl.trim().replace(/\/+$/, ""), headers: [], endpoints: [] };
  return change(doc, "Add connection", (list) => void list.push(connection));
}

/** Name, base URL and headers (replaced as a whole: the editor sends the full list). */
export function updateConnection(doc: ProjectDocument, id: string, patch: { name?: string; baseUrl?: string; headers?: ConnectionHeader[] }): CommandResult {
  if (!getConnection(doc, id)) return fail("not-found", "Connection not found");
  return change(doc, "Edit connection", (list) => {
    const c = list.find((x) => x.id === id);
    if (!c) return;
    if (patch.name !== undefined) c.name = patch.name.trim();
    if (patch.baseUrl !== undefined) c.baseUrl = patch.baseUrl.trim().replace(/\/+$/, "");
    if (patch.headers) c.headers = patch.headers.map((h) => (h.secret ? { name: h.name.trim(), secret: true } : { name: h.name.trim(), value: h.value ?? "" }));
  }, `connection:${id}`);
}

export function removeConnection(doc: ProjectDocument, id: string): CommandResult {
  if (!getConnection(doc, id)) return fail("not-found", "Connection not found");
  if (getConnection(doc, id)?.kind === "supabase") {
    if (supabaseInUse(doc)) return fail("in-use", "A Supabase block still uses this connection");
  } else if (endpointInUse(doc, id)) {
    const usages = endpointUsages(doc, id);
    return fail("in-use", usages.length > 0 ? `${usages.length} endpoint block${usages.length === 1 ? "" : "s"} still call this connection` : "An endpoint block still uses this connection", { usages });
  }
  return change(doc, "Remove connection", (list) => void list.splice(0, list.length, ...list.filter((c) => c.id !== id)));
}

export function addEndpoint(doc: ProjectDocument, connectionId: string, args: { name: string; method: HttpMethod; path: string; inputs?: EndpointDefinition["inputs"] }): CommandResult {
  const connection = getConnection(doc, connectionId);
  if (!connection) return fail("not-found", "Connection not found");
  if (connection.endpoints.length >= ENDPOINT_LIMIT) return fail("invalid-props", `At most ${ENDPOINT_LIMIT} endpoints per connection`);
  const endpoint: EndpointDefinition = { id: createId("endpoint"), name: args.name.trim(), method: args.method, path: args.path.trim(), inputs: args.inputs ?? [] };
  return change(doc, "Add endpoint", (list) => void list.find((c) => c.id === connectionId)?.endpoints.push(endpoint));
}

export function updateEndpoint(doc: ProjectDocument, connectionId: string, endpointId: string, patch: Partial<Omit<EndpointDefinition, "id">>): CommandResult {
  if (!getConnection(doc, connectionId)?.endpoints.some((e) => e.id === endpointId)) return fail("not-found", "Endpoint not found");
  return change(doc, "Edit endpoint", (list) => {
    const e = list.find((c) => c.id === connectionId)?.endpoints.find((x) => x.id === endpointId);
    if (!e) return;
    if (patch.name !== undefined) e.name = patch.name.trim();
    if (patch.method) e.method = patch.method;
    if (patch.path !== undefined) e.path = patch.path.trim();
    if (patch.inputs) e.inputs = patch.inputs;
    if (patch.query !== undefined) {
      if (patch.query.trim() === "") delete e.query;
      else e.query = patch.query;
    }
    if (patch.mockBody !== undefined) {
      if (patch.mockBody.trim() === "") delete e.mockBody;
      else e.mockBody = patch.mockBody;
    }
  }, `endpoint:${endpointId}`);
}

export function removeEndpoint(doc: ProjectDocument, connectionId: string, endpointId: string): CommandResult {
  if (!getConnection(doc, connectionId)?.endpoints.some((e) => e.id === endpointId)) return fail("not-found", "Endpoint not found");
  if (endpointInUse(doc, connectionId, endpointId)) {
    const usages = endpointUsages(doc, connectionId, endpointId);
    return fail("in-use", usages.length > 0 ? `${usages.length} endpoint block${usages.length === 1 ? "" : "s"} still call this endpoint` : "An endpoint block still calls this endpoint", { usages });
  }
  return change(doc, "Remove endpoint", (list) => {
    const c = list.find((x) => x.id === connectionId);
    if (c) c.endpoints = c.endpoints.filter((e) => e.id !== endpointId);
  });
}
