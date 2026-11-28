import { describe, expect, it } from "vitest";
import { parseOpenApi } from "./openapi";

const doc = {
  openapi: "3.0.3",
  info: { title: "My Store API" },
  servers: [{ url: "https://api.example.com/v1/" }],
  paths: {
    "/users/{id}": {
      get: {
        operationId: "getUserById",
        parameters: [{ in: "path", name: "id", schema: { type: "string" } }, { in: "query", name: "active", schema: { type: "boolean" } }],
        responses: { "200": { content: { "application/json": { example: { id: "1", name: "Ada" } } } } },
      },
    },
    "/users": {
      post: {
        operationId: "create_user",
        requestBody: { content: { "application/json": { schema: { type: "object", properties: { name: { type: "string" }, age: { type: "integer" } } } } } },
        responses: { "201": { description: "ok" } },
      },
      get: { operationId: "listUsers", responses: {} },
    },
    "/health": { get: { operationId: "health", responses: {} } },
  },
};

describe("OpenAPI import", () => {
  it("imports a REST connection with endpoints, inputs and example mocks", () => {
    const result = parseOpenApi(JSON.stringify(doc));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({ name: "myStoreApi", baseUrl: "https://api.example.com/v1" });
    expect(result.value.endpoints).toHaveLength(4);
    expect(result.value.endpoints[0]).toMatchObject({
      name: "getUserById", method: "GET", path: "/users/{id}",
      inputs: [{ name: "id", type: "string" }, { name: "active", type: "bool" }],
      mockBody: '{"id":"1","name":"Ada"}',
    });
    expect(result.value.endpoints[1]).toMatchObject({ name: "createUser", method: "POST", inputs: [{ name: "name", type: "string" }, { name: "age", type: "number" }] });
    expect(result.value.endpoints[2]).toMatchObject({ name: "listUsers", method: "GET" });
    expect(result.value.endpoints[3]).toMatchObject({ name: "health", method: "GET" });
    expect(result.warnings).toEqual([]);
  });

  it("derives a name from the path when operationId is missing", () => {
    const result = parseOpenApi(JSON.stringify({ openapi: "3.1.0", info: { title: "T" }, servers: [{ url: "https://x.test" }], paths: { "/orders/{orderId}/items": { delete: { responses: {} } } } }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.endpoints[0]).toMatchObject({ name: "deleteOrdersByOrderIdItems", method: "DELETE", path: "/orders/{orderId}/items" });
  });

  it("rejects invalid JSON and non-OpenAPI 3 documents", () => {
    expect(parseOpenApi("not json")).toMatchObject({ ok: false });
    expect(parseOpenApi('{"swagger":"2.0"}')).toMatchObject({ ok: false });
    const noServer = parseOpenApi('{"openapi":"3.0.0","info":{},"servers":[]}');
    expect(noServer.ok).toBe(true);
    if (noServer.ok) expect(noServer.warnings.some((w) => w.includes("server URL"))).toBe(true);
  });

  it("keeps going with a warning when the server URL is missing", () => {
    const result = parseOpenApi(JSON.stringify({ openapi: "3.0.0", info: { title: "No server" }, servers: [{ url: "{scheme}://api.test" }], paths: { "/ping": { get: { responses: {} } } } }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.baseUrl).toBe("");
    expect(result.value.endpoints).toHaveLength(1);
    expect(result.warnings.some((w) => w.includes("server URL"))).toBe(true);
  });
});
