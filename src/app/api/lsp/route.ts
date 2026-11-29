import { lspRequest, type LspRequest } from "@/server/dart-lsp";

export const dynamic = "force-dynamic";

/** Dart analysis server features need a local SDK, so this endpoint only answers loopback requests. */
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

export async function POST(request: Request): Promise<Response> {
  if (!isLocal(request)) return Response.json({ error: "Dart analysis only works when the studio runs on your own machine (localhost)." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as LspRequest | null;
  if (!body || !["completion", "hover", "signature", "definition"].includes(body.action) || !Array.isArray(body.files) || typeof body.path !== "string") {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  try {
    return Response.json(await lspRequest(body));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Dart analysis server failed" }, { status: 424 });
  }
}
