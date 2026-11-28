import { describe, expect, it } from "vitest";
import { addConnection, addEndpoint, addVariable, insertNode, removeConnection, removeEndpoint, updateConnection, updateEndpoint } from "@/core/commands";
import { connectionsOf, createProject, createWidgetNode, flowErrors, stepsToFlow, type ProjectDocument, type Step, type WidgetNode } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const button = (steps: Step[]): WidgetNode => {
  const n = createWidgetNode("Button") as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, onPressed: { type: "flow", steps } } } as unknown as WidgetNode;
};

function project(): { doc: ProjectDocument; cid: string; getUser: string; create: string } {
  let doc = ok(addVariable(createProject("Conn"), { name: "userId", type: "string", initial: "" }));
  doc = ok(addConnection(doc, { name: "api", baseUrl: "https://api.test/v1/" }));
  const cid = connectionsOf(doc)[0].id;
  doc = ok(updateConnection(doc, cid, { headers: [{ name: "Accept", value: "application/json" }, { name: "Authorization", secret: true }] }));
  doc = ok(addEndpoint(doc, cid, { name: "getUser", method: "GET", path: "/users/{id}", inputs: [{ name: "id", type: "string" }, { name: "limit", type: "number" }] }));
  doc = ok(addEndpoint(doc, cid, { name: "createUser", method: "POST", path: "/users", inputs: [{ name: "name", type: "string" }, { name: "admin", type: "bool" }] }));
  const [getUser, create] = connectionsOf(doc)[0].endpoints.map((e) => e.id);
  return { doc, cid, getUser, create };
}
const files = (doc: ProjectDocument) => Object.fromEntries(generateDart(doc, { project: true }).files.map((f) => [f.path, f.content]));

describe("REST connections", () => {
  it("exports WebSocket and SSE endpoints as Dart streams", () => {
    let socket = ok(addConnection(createProject("Sock"), { name: "socket", baseUrl: "wss://api.test", kind: "websocket" }));
    const sid = connectionsOf(socket)[0].id;
    socket = ok(addEndpoint(socket, sid, { name: "ticks", method: "GET", path: "/ticks", inputs: [] }));
    expect(files(socket)["lib/api.dart"]).toContain("WebSocketChannel.connect(Uri.parse('$_baseUrl/ticks'))");
    expect(files(socket)["pubspec.yaml"]).toContain("web_socket_channel");

    let sse = ok(addConnection(createProject("Sse"), { name: "eventsApi", baseUrl: "https://api.test", kind: "sse" }));
    const eid = connectionsOf(sse)[0].id;
    sse = ok(addEndpoint(sse, eid, { name: "feed", method: "GET", path: "/feed", inputs: [] }));
    const code = files(sse)["lib/api.dart"];
    expect(code).toContain("Stream<String> feed() async*");
    expect(code).toContain("line.startsWith('data:')");
  });

  it("exports GraphQL operations as POST with the query and typed variables", () => {
    let doc = ok(addConnection(createProject("Gql"), { name: "gql", baseUrl: "https://api.test/graphql", kind: "graphql" }));
    const cid = connectionsOf(doc)[0].id;
    doc = ok(addEndpoint(doc, cid, { name: "getUser", method: "POST", path: "/", inputs: [{ name: "id", type: "string" }] }));
    const eid = connectionsOf(doc)[0].endpoints[0].id;
    doc = ok(updateEndpoint(doc, cid, eid, { query: "query GetUser($id: ID!) { user(id: $id) { name } }" }));
    const api = files(doc)["lib/api.dart"];
    expect(api).toContain("http.post(Uri.parse('$_baseUrl')");
    expect(api).toContain("'query': 'query GetUser");
    expect(api).toContain("'variables': {'id': id}");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("returns a configured mock body in preview but calls the API in a real export", () => {
    const { doc, cid, getUser } = project();
    const mocked = ok(updateEndpoint(doc, cid, getUser, { mockBody: '{"name":"Ada"}' }));
    const real = files(mocked)["lib/api.dart"];
    expect(real).toContain("http.get(");
    const preview = Object.fromEntries(generateDart(mocked, { project: true, previewMocks: true }).files.map((f) => [f.path, f.content]))["lib/api.dart"];
    expect(preview).toContain("http.Response('{\"name\":\"Ada\"}', 200)");
    expect(preview).not.toContain("http.get(");
  });

  it("binds response JSON paths into state variables without a Parse JSON block", () => {
    let { doc } = project();
    doc = ok(addVariable(doc, { name: "name", type: "string", initial: "" }));
    const nameId = doc.state?.variables.find((v) => v.name === "name")?.id ?? "";
    const steps: Step[] = [{ type: "http", method: "GET", url: { type: "value", value: "https://api.test/user" }, result: [{ variableId: nameId, path: "user.name" }] }];
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: button(steps) }));
    const code = files(doc)["lib/features/home/presentation/home_screen.dart"];
    expect(code).toContain("jsonStringAt(decoded1, 'user.name') ?? ''");
    expect(code).toContain("ref.read(nameProvider.notifier).set(jsonStringAt(");
    expect(code).toContain("import '../../../shared/utils/json_path.dart';");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("refuses a response binding with a bad path or a missing variable", () => {
    const { doc } = project();
    const badPath: Step = { type: "http", method: "GET", url: { type: "value", value: "https://x" }, result: [{ variableId: doc.state?.variables[0].id ?? "", path: "bad path" }] };
    expect(flowErrors(doc, stepsToFlow([badPath]), { owner: { screenId: doc.screens[0].id }, event: "none" })[0]).toContain("result 1: use a path");
  });

  it("exports a client class per connection and an Env with the secret keys only", () => {
    const f = files(project().doc);
    expect(f["lib/api.dart"]).toBe(`import 'dart:convert';

import 'package:http/http.dart' as http;

import 'env.dart';

/// REST connection "api": https://api.test/v1
class ApiClient {
  const ApiClient._();

  static const String _baseUrl = 'https://api.test/v1';
  static Map<String, String> get _headers => {'Accept': 'application/json', 'Authorization': Env.apiAuthorization};

  static Future<http.Response> getUser({required String id, required num limit}) {
    return http.get(
      Uri.parse('$_baseUrl/users/\${Uri.encodeComponent(id.toString())}').replace(queryParameters: {'limit': limit.toString()}),
      headers: _headers,
    ).timeout(const Duration(seconds: 30));
  }

  static Future<http.Response> createUser({required String name, required bool admin}) {
    return http.post(
      Uri.parse('$_baseUrl/users'),
      headers: {..._headers, 'Content-Type': 'application/json'},
      body: jsonEncode({'name': name, 'admin': admin}),
    ).timeout(const Duration(seconds: 30));
  }
}
`);
    expect(f["lib/env.dart"]).toContain("static const String apiAuthorization = String.fromEnvironment('API_AUTHORIZATION');");
    expect(f["pubspec.yaml"]).toContain("  http: any");
    expect(f["README.md"]).toContain("--dart-define=API_AUTHORIZATION=...");
    expect(JSON.stringify(project().doc)).not.toContain("API_AUTHORIZATION");
  });

  it("an endpoint block awaits the client call and keeps the response like an HTTP block", () => {
    const { doc: base, cid, getUser } = project();
    const steps: Step[] = [
      { type: "endpoint", connectionId: cid, endpointId: getUser, args: { id: { type: "variable", variableId: base.state?.variables[0].id ?? "" }, limit: { type: "value", value: 10 } }, output: { name: "reply" }, status: { name: "code" }, onError: [{ type: "snackbar", message: "Offline" }] },
      { type: "copy", text: { type: "output", name: "reply" } },
    ];
    const doc = ok(insertNode(base, { parentId: base.screens[0].root.id, node: button(steps) }));
    const home = files(doc)["lib/features/home/presentation/home_screen.dart"];
    expect(home).toContain("import '../../../api.dart';");
    expect(home).toContain("final response1 = await ApiClient.getUser(id: ref.read(userIdProvider), limit: 10);");
    expect(home).toContain("reply = response1.body;");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("validates the arguments: all inputs, right types, no extra ones, existing endpoint", () => {
    const { doc, cid, getUser } = project();
    const errors = (step: Step) => flowErrors(doc, stepsToFlow([step]), { owner: { screenId: doc.screens[0].id }, event: "none" });
    expect(errors({ type: "endpoint", connectionId: cid, endpointId: getUser, args: { id: { type: "value", value: "1" } } })[0]).toContain('"limit" needs a value');
    expect(errors({ type: "endpoint", connectionId: cid, endpointId: getUser, args: { id: { type: "value", value: "1" }, limit: { type: "value", value: "ten" } } })[0]).toContain("must be number");
    expect(errors({ type: "endpoint", connectionId: cid, endpointId: getUser, args: { id: { type: "value", value: "1" }, limit: { type: "value", value: 1 }, extra: { type: "value", value: 1 } } })[0]).toContain("not an input");
    expect(errors({ type: "endpoint", connectionId: cid, endpointId: "nope", args: {} })[0]).toContain("no such endpoint");
    expect(errors({ type: "endpoint", connectionId: cid, endpointId: getUser, args: { id: { type: "value", value: 7 }, limit: { type: "value", value: 1 } } })).toEqual([]);
  });

  it("refuses to remove a connection or endpoint an endpoint block still uses", () => {
    const { doc: base, cid, getUser, create } = project();
    const steps: Step[] = [{ type: "endpoint", connectionId: cid, endpointId: getUser, args: { id: { type: "value", value: "1" }, limit: { type: "value", value: 1 } } }];
    const doc = ok(insertNode(base, { parentId: base.screens[0].root.id, node: button(steps) }));
    expect(removeEndpoint(doc, cid, getUser)).toMatchObject({ ok: false, error: { code: "in-use" } });
    expect(removeConnection(doc, cid)).toMatchObject({ ok: false, error: { code: "in-use" } });
    expect(removeEndpoint(doc, cid, create).ok).toBe(true);
  });

  it("a project without connections exports no api or env file", () => {
    const f = files(createProject("Plain"));
    expect(f["lib/api.dart"]).toBeUndefined();
    expect(f["lib/env.dart"]).toBeUndefined();
  });
});
