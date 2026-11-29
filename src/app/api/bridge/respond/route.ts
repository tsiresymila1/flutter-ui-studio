/** The studio tab posts the result of a relayed MCP tool call here. */
import { authorizedToken, respond } from "@/server/mcp-server";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { token?: string; id?: string; ok?: boolean; result?: unknown; error?: string } | null;
  const token = body?.token ?? null;
  if (!authorizedToken(token)) return Response.json({ error: "Invalid or missing studio token." }, { status: 401 });
  if (!body || typeof body.id !== "string" || typeof body.ok !== "boolean") return Response.json({ error: "Bad request" }, { status: 400 });
  const accepted = respond(token!, body.id, {
    ok: body.ok,
    result: body.result,
    error: typeof body.error === "string" ? body.error.slice(0, 2000) : undefined,
  });
  return accepted ? Response.json({ ok: true }) : Response.json({ error: "Unknown or expired tool call" }, { status: 404 });
}
