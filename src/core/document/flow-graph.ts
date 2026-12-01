import { createId } from "./ids";
import {
  START,
  edgeFrom,
  flowStructure,
  nodeOf,
  portsOf,
  type FlowAction,
  type FlowEdge,
  type FlowNode,
  type FlowPoint,
  type FlowPort,
  type NodeBody,
  type NodeKind,
} from "./flow-model";

/** Pure edits of a flow graph. Each returns a new flow, or an `error` the editor shows (the document is never left invalid). */
export type GraphResult = { flow: FlowAction; error?: undefined; nodeId?: string } | { error: string; flow?: undefined; nodeId?: undefined };

const bad = (error: string): GraphResult => ({ error });
const ok = (flow: FlowAction, nodeId?: string): GraphResult => ({ flow, nodeId });

/** Ids reachable by following links from `from` (any port). */
function reachableFrom(flow: FlowAction, from: string): Set<string> {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const id = stack.pop() as string;
    for (const e of flow.edges) if (e.from === id && !seen.has(e.to)) {
      seen.add(e.to);
      stack.push(e.to);
    }
  }
  return seen;
}

/** Whether `port` of `from` (Start or a node) exists. */
export function hasPort(flow: FlowAction, from: string, port: FlowPort): boolean {
  if (from === START) return port === "next";
  const node = nodeOf(flow, from);
  return node ? portsOf(node.body).includes(port) : false;
}

/** Links `from.port` to `to`: replaces what that port pointed at and what pointed at `to`. Refuses loops and missing ports. */
export function connect(flow: FlowAction, from: string, port: FlowPort, to: string): GraphResult {
  if (from === to) return bad("A node cannot link to itself");
  if (!hasPort(flow, from, port)) return bad(`That node has no "${port}" port`);
  if (!nodeOf(flow, to)) return bad("The target node does not exist");
  if (reachableFrom(flow, to).has(from) || (from !== START && from === to)) return bad("That link would create a loop. Use a Repeat or While node to repeat steps");
  const edges = flow.edges.filter((e) => !(e.from === from && e.port === port) && e.to !== to);
  return ok({ ...flow, edges: [...edges, { from, port, to }] });
}

export function disconnect(flow: FlowAction, from: string, port: FlowPort): FlowAction {
  return { ...flow, edges: flow.edges.filter((e) => !(e.from === from && e.port === port)) };
}

/** A fresh node body of `kind`, with values that are valid as they are. */
export function defaultBody(kind: NodeKind, ctx: { variableId?: string; screenId?: string; jsonVariableId?: string; jsonVariableIds?: string[]; scalarVariableId?: string; textVariableId?: string; hasSupabase?: boolean; endpoint?: { connectionId: string; endpointId: string; inputs: readonly { name: string; type: "string" | "number" | "bool" }[] } } = {}): NodeBody | null {
  switch (kind) {
    case "update":
      return ctx.variableId ? { type: "update", variableId: ctx.variableId, op: "reset" } : null;
    case "call":
      return { type: "call", name: "myFunction" };
    case "if":
      return { type: "if", condition: { type: "compare", left: { type: "value", value: "" }, op: "eq", right: { type: "value", value: "" } } };
    case "elseIf":
      return { type: "elseIf", condition: { type: "compare", left: { type: "value", value: "" }, op: "eq", right: { type: "value", value: "" } } };
    case "forEach": {
      const ids = ctx.jsonVariableIds ?? (ctx.jsonVariableId ? [ctx.jsonVariableId] : []);
      return ids.length >= 2 ? { type: "forEach", listVariableId: ids[0], itemVariableId: ids[1] } : null;
    }
    case "setMany":
      return ctx.variableId ? { type: "setMany", changes: [{ variableId: ctx.variableId, op: "reset" }] } : null;
    case "log":
      return { type: "log", message: { type: "value", value: "Hello from the flow" } };
    case "fcm":
      return ctx.variableId ? { type: "fcm", op: "token", variableId: ctx.variableId } : { type: "fcm", op: "permission" };
    case "fileStorage":
      return ctx.variableId ? { type: "fileStorage", op: "load", filename: { type: "value", value: "data.txt" }, variableId: ctx.variableId } : { type: "fileStorage", op: "save", filename: { type: "value", value: "data.txt" } };
    case "analytics":
      return { type: "analytics", eventName: "button_tap" };
    case "adMob":
      return { type: "adMob", format: "interstitial", adUnitId: "ca-app-pub-xxx/yyy" };
    case "iap":
      return ctx.variableId ? { type: "iap", productId: "premium", variableId: ctx.variableId } : { type: "iap", productId: "premium" };
    case "localNotification":
      return { type: "localNotification", title: { type: "value", value: "Hello" } };
    case "permission":
      return { type: "permission", permission: "camera" };
    case "imagePicker":
      return ctx.variableId ? { type: "imagePicker", source: "gallery", variableId: ctx.variableId } : { type: "imagePicker", source: "gallery" };
    case "firebaseAuth":
      return { type: "firebaseAuth", op: "signIn" };
    case "firestore":
      return ctx.variableId ? { type: "firestore", op: "get", collection: "items", variableId: ctx.variableId } : { type: "firestore", op: "get", collection: "items" };
    case "cacheSet":
      return { type: "cacheSet", key: "response", value: { type: "value", value: "" } };
    case "cacheGet":
      return ctx.variableId ? { type: "cacheGet", key: "response", variableId: ctx.variableId } : null;
    case "streamListen":
      return ctx.endpoint && ctx.jsonVariableId ? { type: "streamListen", connectionId: ctx.endpoint.connectionId, endpointId: ctx.endpoint.endpointId, key: "events", variableId: ctx.jsonVariableId } : null;
    case "streamStop":
      return { type: "streamStop", key: "events" };
    case "setAsync":
      return ctx.variableId && ctx.jsonVariableId
        ? { type: "setAsync", op: "start", statusVariableId: ctx.variableId, dataVariableId: ctx.jsonVariableId }
        : null;
    case "repeat":
      return { type: "repeat", count: { type: "value", value: 3 } };
    case "while":
      return { type: "while", condition: { type: "compare", left: { type: "value", value: 0 }, op: "lt", right: { type: "value", value: 3 } } };
    case "navigate":
      return ctx.screenId ? { type: "navigate", screenId: ctx.screenId, mode: "push" } : null;
    case "back":
      return { type: "back" };
    case "snackbar":
      return { type: "snackbar", message: "Message" };
    case "wait":
      return { type: "wait", ms: 1000 };
    case "terminate":
      return { type: "terminate" };
    case "dialog":
      return { type: "dialog", title: "Are you sure?", message: "This cannot be undone.", confirmLabel: "OK", cancelLabel: "Cancel" };
    case "validateForm":
      return { type: "validateForm" };
    case "sheet":
      return { type: "sheet", title: "Title", message: "Message" };
    case "http":
      return { type: "http", method: "GET", url: { type: "value", value: "https://example.com/api" }, output: { name: "response" } };
    case "endpoint":
      return ctx.endpoint
        ? { type: "endpoint", connectionId: ctx.endpoint.connectionId, endpointId: ctx.endpoint.endpointId, args: Object.fromEntries(ctx.endpoint.inputs.map((i) => [i.name, { type: "value", value: i.type === "number" ? 0 : i.type === "bool" ? false : "" } as const])), output: { name: "response" } }
        : null;
    case "supabaseAuth":
      return ctx.hasSupabase ? { type: "supabaseAuth", op: "signIn", email: { type: "value", value: "" }, password: { type: "value", value: "" } } : null;
    case "supabaseTable":
      return ctx.hasSupabase && ctx.jsonVariableId ? { type: "supabaseTable", op: "select", table: "todos", filters: [], variableId: ctx.jsonVariableId } : null;
    case "supabaseRpc":
      return ctx.hasSupabase ? { type: "supabaseRpc", name: "my_function", args: { type: "value", value: "{}" } } : null;
    case "supabaseFunction":
      return ctx.hasSupabase ? { type: "supabaseFunction", name: "my-function", body: { type: "value", value: "{}" } } : null;
    case "supabaseStorage":
      return ctx.hasSupabase && ctx.textVariableId ? { type: "supabaseStorage", op: "publicUrl", bucket: "avatars", path: { type: "value", value: "photo.png" }, into: ctx.textVariableId } : null;
    case "supabaseUser":
      return ctx.hasSupabase && ctx.textVariableId ? { type: "supabaseUser", emailInto: ctx.textVariableId } : null;
    case "supabaseStream":
      return ctx.hasSupabase && ctx.jsonVariableId ? { type: "supabaseStream", key: "todos", table: "todos", filters: [], primaryKey: "id", variableId: ctx.jsonVariableId } : null;
    case "supabaseStreamStop":
      return ctx.hasSupabase ? { type: "supabaseStreamStop", key: "todos" } : null;
    case "storage":
      return { type: "storage", op: "save", key: "key", value: { type: "value", value: "" }, secure: true };
    case "openUrl":
      return { type: "openUrl", url: { type: "value", value: "https://example.com" } };
    case "copy":
      return { type: "copy", text: { type: "value", value: "Text to copy" } };
    case "share":
      return { type: "share", text: { type: "value", value: "Text to share" } };
    case "haptic":
      return { type: "haptic", feedback: "light" };
    case "parseJson":
      return ctx.jsonVariableId ? { type: "parseJson", source: { type: "value", value: "{}" }, variableId: ctx.jsonVariableId } : null;
    case "jsonGet":
      return ctx.jsonVariableId && ctx.scalarVariableId ? { type: "jsonGet", variableId: ctx.jsonVariableId, path: "", into: ctx.scalarVariableId } : null;
  }
}

/**
 * Adds a node. With `attach`, it goes onto that port: a free port just links to it; a taken port inserts the node in the
 * middle (the old target hangs off the new node's `next`). Without it the node is left unlinked.
 */
export function addNode(flow: FlowAction, body: NodeBody, position: FlowPoint, attach?: { from: string; port: FlowPort }): GraphResult {
  const node: FlowNode = { id: createId("node"), position, body };
  let next: FlowAction = { ...flow, nodes: [...flow.nodes, node] };
  if (!attach) return ok(next, node.id);
  if (!hasPort(flow, attach.from, attach.port)) return bad(`That node has no "${attach.port}" port`);
  const taken = edgeFrom(next, attach.from, attach.port);
  const edges: FlowEdge[] = next.edges.filter((e) => e !== taken);
  edges.push({ from: attach.from, port: attach.port, to: node.id });
  if (taken) {
    if (!portsOf(body).includes("next")) return bad("A Stop node cannot go in the middle of a chain: nothing can follow it");
    edges.push({ from: node.id, port: "next", to: taken.to });
  }
  next = { ...next, edges };
  return ok(next, node.id);
}

/** Removes a node and its links; its predecessor is re-linked to its `next` so deleting a node in a chain keeps the chain. */
export function removeNode(flow: FlowAction, id: string): FlowAction {
  const incoming = flow.edges.find((e) => e.to === id);
  const after = flow.edges.find((e) => e.from === id && e.port === "next");
  const edges = flow.edges.filter((e) => e.from !== id && e.to !== id);
  if (incoming && after) edges.push({ from: incoming.from, port: incoming.port, to: after.to });
  return { ...flow, nodes: flow.nodes.filter((n) => n.id !== id), edges };
}

export function moveNode(flow: FlowAction, id: string, position: FlowPoint): FlowAction {
  if (id === START) return { ...flow, start: position };
  return { ...flow, nodes: flow.nodes.map((n) => (n.id === id ? { ...n, position } : n)) };
}

/** Replaces a node's settings; links to ports the new kind does not have are dropped (the `next` link is kept). */
export function updateBody(flow: FlowAction, id: string, body: NodeBody): FlowAction {
  const ports = new Set<FlowPort>(portsOf(body));
  return {
    ...flow,
    nodes: flow.nodes.map((n) => (n.id === id ? { ...n, body } : n)),
    edges: flow.edges.filter((e) => e.from !== id || ports.has(e.port)),
  };
}

/** The flow as nested steps is empty: nothing is connected to Start. */
export const flowIsEmpty = (flow: FlowAction): boolean => flowStructure(flow).steps.length === 0;

/** A copy without any `navigate` node that targets `screenId` (chains are kept: see `removeNode`). */
export function withoutNavigateNodes(flow: FlowAction, screenId: string): FlowAction {
  let next = flow;
  for (const n of flow.nodes) if (n.body.type === "navigate" && n.body.screenId === screenId) next = removeNode(next, n.id);
  return next;
}
