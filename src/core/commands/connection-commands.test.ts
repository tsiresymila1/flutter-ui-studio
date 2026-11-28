import { describe, expect, it } from "vitest";
import { createProject, createWidgetNode, connectionsOf, parseProject, singleNodeFlow, validateInvariants, type ProjectDocument, type WidgetNode } from "@/core/document";
import { addConnection, addEndpoint, removeConnection, removeEndpoint, insertNode, setNodeProp, updateConnection, updateEndpoint } from "./index";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const refused = (r: unknown): string => {
  const s = r as { ok: boolean; error?: { message: string } };
  if (s.ok) throw new Error("expected a refusal");
  return s.error?.message ?? "";
};

describe("connection commands", () => {
  it("adds a connection (trailing slash dropped), edits it and its headers, and keeps the document valid", () => {
    let doc = ok(addConnection(createProject("C"), { name: "api", baseUrl: "https://api.test/v1/" }));
    const id = connectionsOf(doc)[0].id;
    expect(connectionsOf(doc)[0].baseUrl).toBe("https://api.test/v1");
    doc = ok(updateConnection(doc, id, { headers: [{ name: "Accept", value: "application/json" }, { name: "Authorization", secret: true, value: "ignored" }] }));
    expect(connectionsOf(doc)[0].headers).toEqual([{ name: "Accept", value: "application/json" }, { name: "Authorization", secret: true }]);
    expect(validateInvariants(doc)).toEqual([]);
    expect(parseProject(JSON.parse(JSON.stringify(doc))).ok).toBe(true);
  });

  it("refuses bad names, URLs, headers, paths and duplicates", () => {
    const doc = ok(addConnection(createProject("C"), { name: "api", baseUrl: "https://api.test" }));
    const id = connectionsOf(doc)[0].id;
    expect(refused(addConnection(doc, { name: "api", baseUrl: "https://b.test" }))).toContain("used twice");
    expect(refused(addConnection(doc, { name: "Bad Name", baseUrl: "https://b.test" }))).toBeTruthy();
    expect(refused(addConnection(doc, { name: "b", baseUrl: "ftp://b.test" }))).toContain("http(s)");
    expect(refused(addConnection(doc, { name: "b", baseUrl: "https://b.test/?key=1" }))).toContain("http(s)");
    expect(refused(updateConnection(doc, id, { headers: [{ name: "A B", value: "x" }] }))).toContain("not a header name");
    expect(refused(updateConnection(doc, id, { headers: [{ name: "X", value: "1" }, { name: "x", value: "2" }] }))).toContain("twice");
    expect(refused(addEndpoint(doc, id, { name: "get", method: "GET", path: "users" }))).toContain("Start with /");
    expect(refused(addEndpoint(doc, id, { name: "get", method: "GET", path: "/users/{id}" }))).toContain("no input");
    expect(refused(addEndpoint(doc, id, { name: "toString", method: "GET", path: "/x" }))).toContain("taken");
  });

  it("two secret headers cannot map to the same key", () => {
    let doc = ok(addConnection(createProject("C"), { name: "my", baseUrl: "https://a.test" }));
    doc = ok(addConnection(doc, { name: "myApi", baseUrl: "https://b.test" }));
    const [a, b] = connectionsOf(doc);
    doc = ok(updateConnection(doc, a.id, { headers: [{ name: "Api-X", secret: true }] }));
    expect(refused(updateConnection(doc, b.id, { headers: [{ name: "X", secret: true }] }))).toContain("same key");
  });

  it("adds, edits and removes endpoints with typed inputs", () => {
    let doc = ok(addConnection(createProject("C"), { name: "api", baseUrl: "https://api.test" }));
    const id = connectionsOf(doc)[0].id;
    doc = ok(addEndpoint(doc, id, { name: "getUser", method: "GET", path: "/users/{id}", inputs: [{ name: "id", type: "string" }] }));
    const eid = connectionsOf(doc)[0].endpoints[0].id;
    doc = ok(updateEndpoint(doc, id, eid, { inputs: [{ name: "id", type: "string" }, { name: "limit", type: "number" }] }));
    expect(connectionsOf(doc)[0].endpoints[0].inputs).toHaveLength(2);
    doc = ok(removeEndpoint(doc, id, eid));
    expect(connectionsOf(doc)[0].endpoints).toEqual([]);
    doc = ok(removeConnection(doc, id));
    expect(doc.connections).toBeUndefined();
  });
});


  it("reports the exact flow blocks that still call an endpoint", () => {
    let doc = ok(addConnection(createProject("Ref"), { name: "api", baseUrl: "https://api.test" }));
    const cid = connectionsOf(doc)[0].id;
    doc = ok(addEndpoint(doc, cid, { name: "getUser", method: "GET", path: "/users", inputs: [] }));
    const eid = connectionsOf(doc)[0].endpoints[0].id;
    const button = createWidgetNode("Button") as WidgetNode;
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: button }));
    doc = ok(setNodeProp(doc, button.id, "onPressed", singleNodeFlow({ type: "endpoint", connectionId: cid, endpointId: eid, args: {} })));
    const result = removeEndpoint(doc, cid, eid);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.usages).toMatchObject([{ screenId: doc.screens[0].id, path: "onPressed" }]);
      expect(result.error.usages?.[0].nodeId).toBeTruthy();
      expect(result.error.message).toContain("1 endpoint block");
    }
    const removedConnection = removeConnection(doc, cid);
    expect(removedConnection.ok).toBe(false);
    if (!removedConnection.ok) expect(removedConnection.error.usages?.length).toBe(1);
  });

describe("Supabase connections", () => {
  it("adds one Supabase connection (no headers or endpoints), refuses a second, and keeps the anon key out of the document", () => {
    let doc = ok(addConnection(createProject("S"), { name: "supabase", baseUrl: "https://abc.supabase.co/", kind: "supabase" }));
    const id = connectionsOf(doc)[0].id;
    expect(connectionsOf(doc)[0]).toMatchObject({ kind: "supabase", baseUrl: "https://abc.supabase.co", headers: [], endpoints: [] });
    expect(validateInvariants(doc)).toEqual([]);
    expect(parseProject(JSON.parse(JSON.stringify(doc))).ok).toBe(true);
    expect(refused(addConnection(doc, { name: "second", baseUrl: "https://def.supabase.co", kind: "supabase" }))).toContain("at most one Supabase");
    expect(refused(updateConnection(doc, id, { headers: [{ name: "X-Key", value: "1" }] }))).toContain("no headers or endpoints");
    expect(refused(addEndpoint(doc, id, { name: "go", method: "GET", path: "/go" }))).toContain("no headers or endpoints");
    expect(refused(updateConnection(doc, id, { baseUrl: "not a url" }))).toContain("http(s) or ws(s) address");
    doc = ok(addConnection(doc, { name: "api", baseUrl: "https://api.test" }));
    expect(connectionsOf(doc)).toHaveLength(2);
    expect(ok(removeConnection(doc, id)).connections).toHaveLength(1);
  });
});
