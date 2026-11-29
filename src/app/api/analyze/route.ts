import { analyzeProject, type AnalysisFile } from "@/server/dart-analyzer";

export const dynamic = "force-dynamic";

/** Real Dart analysis needs the Flutter SDK, so this endpoint only answers loopback requests. */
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
  const body = (await request.json().catch(() => null)) as { files?: AnalysisFile[] } | null;
  if (!body || !Array.isArray(body.files) || body.files.length === 0 || body.files.length > 400) return Response.json({ error: "Bad request" }, { status: 400 });
  if (body.files.some((f) => typeof f.path !== "string" || typeof f.content !== "string")) return Response.json({ error: "Bad files" }, { status: 400 });
  try {
    const result = await analyzeProject(body.files);
    return Response.json(result);
  } catch (error) {
    return Response.json({ diagnostics: [], error: error instanceof Error ? error.message : "Flutter was not found" }, { status: 424 });
  }
}
