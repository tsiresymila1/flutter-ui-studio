import { HTTP_METHODS, type HttpMethod } from "./flow-model";
import { baseUrlError, type EndpointInput, type EndpointInputType } from "./connections";

/**
 * Imports the useful part of an OpenAPI 3 JSON document into the studio's connection model: one REST connection,
 * one endpoint per operation, with path/query/body inputs and an optional example response used as a preview mock.
 * Unknown or unsupported constructs are reported as warnings instead of failing the whole import.
 */

export type ImportedEndpoint = {
  name: string;
  method: HttpMethod;
  path: string;
  inputs: EndpointInput[];
  mockBody?: string;
};
export type ImportedConnection = { name: string; baseUrl: string; endpoints: ImportedEndpoint[] };
export type OpenApiResult = { ok: true; value: ImportedConnection; warnings: string[] } | { ok: false; error: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const METHODS = new Set<string>(HTTP_METHODS.map((m) => m.toLowerCase()));

/** LowerCamelCase Dart identifier, or null when the text has nothing usable. */
function identifier(text: string, fallback: string): string {
  const words = text.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
  const joined = words.map((w, i) => (i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase())).join("");
  const clean = joined.replace(/^[^A-Za-z]+/, "");
  return clean.slice(0, 40) || fallback;
}

function fromOperationId(id: string, fallback: string): string {
  // `getUserById` and `get_user_by_id` both stay readable; `users.list` becomes `usersList`.
  return identifier(id.replace(/[._-]+/g, " "), fallback);
}

function fromPath(method: string, path: string): string {
  const segments = path.split("/").filter(Boolean).map((s) => (s.startsWith("{") ? `By${identifier(s.slice(1, -1), "id")[0].toUpperCase()}${identifier(s.slice(1, -1), "id").slice(1)}` : identifier(s, "item")[0].toUpperCase() + identifier(s, "item").slice(1)));
  return identifier(method.toLowerCase() + segments.join(""), `${method.toLowerCase()}Endpoint`);
}

function inputType(schema: unknown): EndpointInputType | null {
  if (!isObject(schema)) return null;
  const type = schema.type;
  if (type === "string") return "string";
  if (type === "integer" || type === "number") return "number";
  if (type === "boolean") return "bool";
  // An enum of strings is still text.
  if (Array.isArray(schema.enum) && schema.enum.every((v) => typeof v === "string")) return "string";
  return null;
}

function exampleBody(operation: Record<string, unknown>): string | undefined {
  const responses = isObject(operation.responses) ? operation.responses : null;
  for (const code of ["200", "201", "2XX", "default"]) {
    const response = responses?.[code];
    if (!isObject(response)) continue;
    const content = isObject(response.content) ? response.content : null;
    const json = content?.["application/json"];
    if (!isObject(json)) continue;
    if (json.example !== undefined) return JSON.stringify(json.example);
    const examples = isObject(json.examples) ? Object.values(json.examples) : [];
    const first = examples.find((e) => isObject(e) && e.value !== undefined);
    if (isObject(first) && first.value !== undefined) return JSON.stringify(first.value);
  }
  return undefined;
}

/** Parses an OpenAPI 3 JSON string. Returns a connection ready to be added, plus a list of non-fatal warnings. */
export function parseOpenApi(text: string): OpenApiResult {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return { ok: false, error: "This is not valid JSON. Paste the OpenAPI document as JSON." };
  }
  if (!isObject(doc)) return { ok: false, error: "The document must be a JSON object." };
  const version = typeof doc.openapi === "string" ? doc.openapi : "";
  if (!version.startsWith("3.")) return { ok: false, error: "Only OpenAPI 3.x JSON is supported (look for \"openapi\": \"3.…\")." };
  const warnings: string[] = [];
  const info = isObject(doc.info) ? doc.info : {};
  const name = identifier(String(info.title ?? ""), "importedApi");
  const servers = Array.isArray(doc.servers) ? doc.servers : [];
  const first = servers.find((s) => isObject(s) && typeof s.url === "string" && !s.url.includes("{"));
  const rawUrl = isObject(first) ? String(first.url ?? "") : "";
  const baseUrl = rawUrl.replace(/\/+$/, "");
  if (!baseUrl) {
    warnings.push("No server URL found; set the base URL on the connection after importing.");
  } else if (baseUrlError(baseUrl)) {
    return { ok: false, error: baseUrlError(baseUrl) ?? "Invalid server URL" };
  }

  const endpoints: ImportedEndpoint[] = [];
  const names = new Set<string>();
  const paths = isObject(doc.paths) ? doc.paths : {};
  for (const [path, item] of Object.entries(paths)) {
    if (!isObject(item)) continue;
    if (typeof path !== "string" || !path.startsWith("/")) {
      warnings.push(`Skipped path "${path}": it must start with /.`);
      continue;
    }
    for (const [rawMethod, operation] of Object.entries(item)) {
      const method = rawMethod.toLowerCase();
      if (!METHODS.has(method) || !isObject(operation)) continue;
      const fallback = fromPath(method, path);
      const wanted = typeof operation.operationId === "string" ? fromOperationId(operation.operationId, fallback) : fallback;
      let name = wanted;
      for (let i = 2; names.has(name); i += 1) name = `${wanted.slice(0, 36)}${i}`;
      names.add(name);
      const inputs: EndpointInput[] = [];
      const seen = new Set<string>();
      const addInput = (rawName: unknown, rawType: unknown) => {
        if (inputs.length >= 12) return;
        const key = typeof rawName === "string" ? identifier(rawName, "") : "";
        const type = inputType(rawType);
        if (!key || !type || seen.has(key)) return;
        seen.add(key);
        inputs.push({ name: key, type });
      };
      const parameters = Array.isArray(operation.parameters) ? operation.parameters : [];
      for (const parameter of parameters) {
        if (!isObject(parameter)) continue;
        if (parameter.in === "path" || parameter.in === "query") addInput(parameter.name, parameter.schema);
      }
      const requestBody = isObject(operation.requestBody) ? operation.requestBody : null;
      const bodyContent = isObject(requestBody?.content) ? requestBody?.content : null;
      const json = isObject(bodyContent?.["application/json"]) ? bodyContent?.["application/json"] : null;
      const properties = isObject(json?.schema) && isObject(json.schema.properties) ? json.schema.properties : null;
      if (properties) for (const [key, schema] of Object.entries(properties)) addInput(key, schema);
      const mockBody = exampleBody(operation);
      endpoints.push({ name, method: method.toUpperCase() as HttpMethod, path, inputs, ...(mockBody ? { mockBody } : {}) });
      if (endpoints.length >= 50) break;
    }
    if (endpoints.length >= 50) {
      warnings.push("Imported the first 50 operations; the rest were skipped.");
      break;
    }
  }
  if (endpoints.length === 0) warnings.push("No GET/POST/PUT/PATCH/DELETE operations were found in this document.");
  return { ok: true, value: { name, baseUrl, endpoints }, warnings };
}
