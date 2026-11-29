import { mcpCall, mcpConfigured, mcpTools } from "@/server/mcp";

export const dynamic = "force-dynamic";

function isLocal(request: Request): boolean {
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  const origin = request.headers.get("origin");
  let originHost = host;
  try {
    if (origin) originHost = new URL(origin).hostname;
  } catch {
    return false;
  }
  const loopback = (h: string) => h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1";
  return loopback(host) && loopback(originHost);
}

export async function GET(request: Request): Promise<Response> {
  if (!isLocal(request)) return Response.json({ error: "MCP is only available from this machine." }, { status: 403 });
  if (!mcpConfigured()) return Response.json({ configured: false, command: null, tools: [] });
  try {
    const tools = await mcpTools();
    return Response.json({ configured: true, command: process.env.MCP_COMMAND, tools });
  } catch (error) {
    return Response.json({ configured: true, command: process.env.MCP_COMMAND, tools: [], error: error instanceof Error ? error.message : "MCP failed" });
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!isLocal(request)) return Response.json({ error: "MCP is only available from this machine." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { name?: string; args?: unknown } | null;
  if (!body || typeof body.name !== "string") return Response.json({ error: "Bad request" }, { status: 400 });
  try {
    return Response.json({ result: await mcpCall(body.name, body.args) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "MCP call failed" }, { status: 502 });
  }
}
