/**
 * MCP server exposed by the studio so an external agent (Claude Code, Codex, …) can drive the editor.
 * The project lives in the browser, so tool calls are relayed to the open tab over an SSE bridge.
 * The server itself never stores a document.
 */
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const MCP_TOOL_NAMES = [
  "studio_status",
  "list_screens",
  "get_project_summary",
  "add_screen",
  "add_widget",
  "rename_screen",
  "export_project",
] as const;

export const MCP_TOOLS = [
  { name: "studio_status", description: "Project name, counts and bridge status.", inputSchema: { type: "object", properties: {} } },
  { name: "list_screens", description: "List the screens of the open project.", inputSchema: { type: "object", properties: {} } },
  { name: "get_project_summary", description: "Summarize screens, variables, functions, components and connections.", inputSchema: { type: "object", properties: {} } },
  {
    name: "add_screen",
    description: "Create a new screen in the open project.",
    inputSchema: { type: "object", properties: { name: { type: "string", minLength: 1, maxLength: 60 } }, required: ["name"] },
  },
  {
    name: "add_widget",
    description: "Insert a widget into a screen or another widget. Allowed types: Text, Button, TextField, Card, Switch, ListView, Row, Column.",
    inputSchema: {
      type: "object",
      properties: {
        screenId: { type: "string", minLength: 1 },
        type: { type: "string", enum: ["Text", "Button", "TextField", "Card", "Switch", "ListView", "Row", "Column"] },
        parentId: { type: "string", description: "Optional widget id; defaults to the screen root." },
        props: { type: "object", description: "Optional widget properties, e.g. { \"text\": \"Hello\" }." },
      },
      required: ["screenId", "type"],
    },
  },
  {
    name: "rename_screen",
    description: "Rename an existing screen.",
    inputSchema: { type: "object", properties: { screenId: { type: "string", minLength: 1 }, name: { type: "string", minLength: 1, maxLength: 60 } }, required: ["screenId", "name"] },
  },
  { name: "export_project", description: "Return the full project document as JSON.", inputSchema: { type: "object", properties: {} } },
] as const;

const empty = z.object({}).passthrough();
const ARG_SCHEMAS: Record<string, z.ZodTypeAny> = {
  studio_status: empty,
  list_screens: empty,
  get_project_summary: empty,
  add_screen: z.object({ name: z.string().min(1).max(60) }),
  add_widget: z.object({
    screenId: z.string().min(1),
    type: z.enum(["Text", "Button", "TextField", "Card", "Switch", "ListView", "Row", "Column"]),
    parentId: z.string().min(1).optional(),
    props: z.record(z.string(), z.unknown()).optional(),
  }),
  rename_screen: z.object({ screenId: z.string().min(1), name: z.string().min(1).max(60) }),
  export_project: empty,
};

export type ToolCallEvent = { type: "tool_call"; id: string; name: string; args: Record<string, unknown> };
type BridgeResult = { ok: boolean; result?: unknown; error?: string };
type Pending = { resolve: (value: BridgeResult) => void; timer: ReturnType<typeof setTimeout> };
type Connection = { send: (event: ToolCallEvent) => void; pending: Map<string, Pending> };

const TIMEOUT_MS = 60_000;
const registry = ((globalThis as { __studioMcpBridge?: Map<string, Connection> }).__studioMcpBridge ??= new Map<string, Connection>());

/** Bearer header (MCP clients) or raw token (SSE query parameter). */
export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  return header?.replace(/^Bearer\s+/i, "").trim() || null;
}

export function authorizedToken(token: string | null): boolean {
  const expected = process.env.STUDIO_MCP_TOKEN?.trim();
  if (!expected || !token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function mcpConfigured(): boolean {
  return Boolean(process.env.STUDIO_MCP_TOKEN?.trim());
}

/** Registers the open tab for a token. A new tab replaces the previous one. */
export function connect(token: string, send: (event: ToolCallEvent) => void): () => void {
  const previous = registry.get(token);
  if (previous) failAll(previous, "This studio tab was replaced by a new connection.");
  const connection: Connection = { send, pending: new Map() };
  registry.set(token, connection);
  return () => {
    if (registry.get(token) !== connection) return;
    registry.delete(token);
    failAll(connection, "The studio tab disconnected.");
  };
}

function failAll(connection: Connection, error: string): void {
  for (const [id, pending] of connection.pending) {
    clearTimeout(pending.timer);
    pending.resolve({ ok: false, error });
    connection.pending.delete(id);
  }
}

export function isConnected(token: string): boolean {
  return registry.has(token);
}

/** Resolves the matching tool call in the connected tab. */
export function respond(token: string, id: string, result: BridgeResult): boolean {
  const pending = registry.get(token)?.pending.get(id);
  if (!pending) return false;
  clearTimeout(pending.timer);
  registry.get(token)?.pending.delete(id);
  pending.resolve(result);
  return true;
}

/** Sends a tool call to the tab and waits for its answer. */
export function relay(token: string, name: string, args: Record<string, unknown>): Promise<unknown> {
  const connection = registry.get(token);
  if (!connection) return Promise.reject(new Error("No studio tab is connected with this token. Open the studio and enter the token in the MCP panel."));
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      connection.pending.delete(id);
      reject(new Error("The studio tab did not respond within 60 seconds."));
    }, TIMEOUT_MS);
    connection.pending.set(id, {
      timer,
      resolve: (value) => (value.ok ? resolve(value.result) : reject(new Error(value.error ?? "The studio tab reported an error."))),
    });
    try {
      connection.send({ type: "tool_call", id, name, args });
    } catch (error) {
      clearTimeout(timer);
      connection.pending.delete(id);
      reject(error instanceof Error ? error : new Error("Could not reach the studio tab."));
    }
  });
}

export type RpcRequest = { jsonrpc: "2.0"; id?: string | number; method: string; params?: Record<string, unknown> };
export type RpcResponse = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string } };

const rpcSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

const textResult = (value: unknown, isError = false) => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }], isError });

/** Handles one MCP JSON-RPC message. Returns null for notifications (no response). */
export async function handleRpc(body: unknown, token: string): Promise<RpcResponse | null> {
  const parsed = rpcSchema.safeParse(body);
  if (!parsed.success) return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } };
  const { id, method, params } = parsed.data;
  if (id === undefined) return null;
  const reply = (result: unknown): RpcResponse => ({ jsonrpc: "2.0", id, result });
  const error = (code: number, message: string): RpcResponse => ({ jsonrpc: "2.0", id, error: { code, message } });

  if (method === "initialize") {
    return reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "flutter-ui-studio", version: "1.0.0" } });
  }
  if (method === "tools/list") return reply({ tools: MCP_TOOLS });
  if (method !== "tools/call") return error(-32601, `Method not found: ${method}`);

  const name = typeof params?.name === "string" ? params.name : "";
  const schema = ARG_SCHEMAS[name];
  if (!schema) return error(-32602, `Unknown tool: ${name}`);
  const args = schema.safeParse(params?.arguments ?? {});
  if (!args.success) return reply(textResult(`Invalid arguments for ${name}: ${args.error.issues[0]?.message ?? "invalid"}`, true));
  try {
    const result = await relay(token, name, args.data as Record<string, unknown>);
    return reply(textResult(result));
  } catch (caught) {
    return reply(textResult(caught instanceof Error ? caught.message : "Tool call failed", true));
  }
}
