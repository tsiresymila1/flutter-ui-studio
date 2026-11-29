/**
 * Minimal MCP (Model Context Protocol) stdio client. Configure a server with MCP_COMMAND / MCP_ARGS, e.g.
 * MCP_COMMAND=npx MCP_ARGS='["-y","@modelcontextprotocol/server-filesystem","/path"]'.
 * The bridge is server-side and loopback-only: the browser never talks to the MCP process directly.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { readMessages } from "./dart-lsp";

export type McpTool = { name: string; description?: string; inputSchema?: unknown };
export type McpStatus = { configured: boolean; command: string | null; tools: number };

const encode = (message: unknown): string => {
  const json = JSON.stringify(message);
  return `Content-Length: ${Buffer.byteLength(json, "utf8")}\r\n\r\n${json}`;
};

function args(): string[] {
  const raw = process.env.MCP_ARGS?.trim();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : raw.split(/\s+/);
  } catch {
    return raw.split(/\s+/);
  }
}

export function mcpConfigured(): boolean {
  return Boolean(process.env.MCP_COMMAND?.trim());
}

class McpClient {
  private proc: ChildProcessWithoutNullStreams;
  private nextId = 1;
  private pending = new Map<number, (value: Record<string, unknown>) => void>();
  private chunks: Buffer[] = [];

  constructor() {
    const command = process.env.MCP_COMMAND!.trim();
    this.proc = spawn(command, args(), { env: process.env, shell: false });
    this.proc.stdout.on("data", (chunk: Buffer) => {
      this.chunks.push(chunk);
      const { messages, rest } = readMessages(this.chunks);
      this.chunks = [rest];
      for (const message of messages) {
        const id = typeof message.id === "number" ? message.id : null;
        if (id !== null && this.pending.has(id)) {
          this.pending.get(id)?.(message);
          this.pending.delete(id);
        }
      }
    });
  }

  request(method: string, params: unknown): Promise<Record<string, unknown>> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP timed out on ${method}`));
      }, 20_000);
      this.pending.set(id, (value) => { clearTimeout(timeout); resolve(value); });
      this.proc.stdin.write(encode({ jsonrpc: "2.0", id, method, params }));
    });
  }

  notify(method: string, params: unknown): void {
    this.proc.stdin.write(encode({ jsonrpc: "2.0", method, params }));
  }

  close(): void {
    this.proc.kill("SIGKILL");
  }
}

async function withClient<T>(work: (client: McpClient) => Promise<T>): Promise<T> {
  if (!mcpConfigured()) throw new Error("No MCP server configured. Set MCP_COMMAND (and optionally MCP_ARGS) on the server.");
  const client = new McpClient();
  try {
    await client.request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "flutter-ui-studio", version: "1" },
    });
    client.notify("notifications/initialized", {});
    return await work(client);
  } finally {
    client.close();
  }
}

export async function mcpTools(): Promise<McpTool[]> {
  const result = await withClient((client) => client.request("tools/list", {}));
  const list = (result.result as { tools?: McpTool[] } | undefined)?.tools ?? [];
  return list.map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema }));
}

export async function mcpCall(name: string, input: unknown): Promise<unknown> {
  if (!name || name.length > 120) throw new Error("Invalid tool name");
  const result = await withClient((client) => client.request("tools/call", { name, arguments: input ?? {} }));
  if (result.error) throw new Error(JSON.stringify(result.error));
  return result.result;
}
