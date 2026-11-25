/**
 * Short-lived hosting for the preview archive. DartPad loads a project (pubspec + lib/) from a tar URL (`?url=`), and the
 * archive is too big to travel inside that URL. POST stores the tar (kept in memory for a few minutes), GET serves it to DartPad.
 * In-memory on purpose: run it as one Node process (`next start` / the Docker image), not on a multi-instance serverless host.
 */
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_ENTRIES = 50;
const TTL_MS = 15 * 60 * 1000;

type Entry = { bytes: Uint8Array; expires: number };
const store: Map<string, Entry> = ((globalThis as { __previewArchives?: Map<string, Entry> }).__previewArchives ??= new Map());

const CORS = { "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin" };

function prune(): void {
  const now = Date.now();
  for (const [id, e] of store) if (e.expires <= now) store.delete(id);
  // Map keeps insertion order: drop the oldest beyond the cap.
  while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string);
}

export async function POST(request: Request): Promise<Response> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BYTES) return Response.json({ error: "Archive too large" }, { status: 413 });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_BYTES) return Response.json({ error: "Empty or too large archive" }, { status: 413 });
  prune();
  const id = crypto.randomUUID();
  store.set(id, { bytes, expires: Date.now() + TTL_MS });
  return Response.json({ id });
}

export async function GET(request: Request): Promise<Response> {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  prune();
  const entry = store.get(id);
  if (!entry) return new Response("Archive expired or unknown", { status: 404, headers: CORS });
  return new Response(entry.bytes as BodyInit, { headers: { ...CORS, "Content-Type": "application/x-tar", "Cache-Control": "no-store" } });
}
