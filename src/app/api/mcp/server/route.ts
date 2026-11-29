/** MCP Streamable HTTP endpoint. Claude Code connects here with a Bearer token. */
import { MCP_TOOLS, authorizedToken, bearerToken, handleRpc, isConnected } from "@/server/mcp-server";

export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, MCP-Protocol-Version",
};

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS });
}

export async function GET(request: Request): Promise<Response> {
  const token = bearerToken(request);
  if (!authorizedToken(token)) return Response.json({ error: "Invalid or missing studio token." }, { status: 401, headers: CORS });
  return Response.json(
    { name: "flutter-ui-studio", transport: "streamable-http", connected: isConnected(token!), tools: MCP_TOOLS.map((tool) => ({ name: tool.name, description: tool.description })) },
    { headers: CORS },
  );
}

export async function POST(request: Request): Promise<Response> {
  const token = bearerToken(request);
  if (!authorizedToken(token)) return Response.json({ error: "Invalid or missing studio token." }, { status: 401, headers: CORS });
  const body = await request.json().catch(() => null);
  const response = await handleRpc(body, token!);
  // JSON-RPC notifications have no response.
  if (response === null) return new Response(null, { status: 202, headers: CORS });
  return Response.json(response, { headers: CORS });
}
