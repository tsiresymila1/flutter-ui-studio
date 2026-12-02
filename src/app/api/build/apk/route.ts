/** Async APK build: POST starts a job on the Flutter builder, GET polls status, GET /download streams the APK. */
import { parseProject } from "@/core/document/validate";
import { buildDartExport } from "@/features/code/useDartExport";
import { createZip, type ZipEntry } from "@/shared/zip";
import type { ProjectDocument } from "@/core/document";

export const dynamic = "force-dynamic";

const BUILDER_URL = (process.env.BUILDER_URL?.trim() || "http://builder:3100").replace(/\/$/, "");

export async function POST(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { doc?: ProjectDocument } | null;
  if (!body?.doc) return Response.json({ error: "Bad request" }, { status: 400 });
  const parsed = parseProject(body.doc);
  if (!parsed.ok) return Response.json({ error: `Invalid project: ${parsed.errors[0]?.message ?? "unknown"}` }, { status: 400 });
  const result = buildDartExport(parsed.value);
  const errors = result.allDiagnostics.filter((d) => d.severity === "error");
  if (errors.length > 0) return Response.json({ error: `The project has ${errors.length} codegen error${errors.length === 1 ? "" : "s"}; fix them first.` }, { status: 400 });
  const entries: ZipEntry[] = result.files.map((f) => ({ path: f.path, data: f.content }));
  const zip = createZip(entries);
  const start = await fetch(`${BUILDER_URL}/build`, { method: "POST", body: zip as BodyInit }).catch(() => null);
  if (!start) return Response.json({ error: "The Flutter builder is not reachable (is the builder service running?)" }, { status: 502 });
  if (!start.ok) {
    const message = await start.text().catch(() => "Could not start the build");
    return Response.json({ error: message.slice(0, 4000) }, { status: 502 });
  }
  const { jobId } = (await start.json()) as { jobId: string };
  return Response.json({ jobId });
}

export async function GET(request: Request): Promise<Response> {
  const jobId = new URL(request.url).searchParams.get("jobId");
  if (!jobId) return Response.json({ error: "Missing jobId" }, { status: 400 });
  const download = new URL(request.url).searchParams.get("download");
  const path = download ? `/download/${jobId}` : `/status/${jobId}`;
  const builderResponse = await fetch(`${BUILDER_URL}${path}`).catch(() => null);
  if (!builderResponse) return Response.json({ error: "The Flutter builder is not reachable" }, { status: 502 });
  if (!builderResponse.ok && !download) {
    const message = await builderResponse.text().catch(() => "Unknown job");
    return Response.json({ error: message.slice(0, 4000) }, { status: builderResponse.status });
  }
  if (download) {
    const apk = await builderResponse.arrayBuffer();
    return new Response(apk, {
      headers: { "Content-Type": "application/vnd.android.package-archive", "Content-Disposition": 'attachment; filename="app-release.apk"' },
    });
  }
  const status = (await builderResponse.json()) as { status: string; log: string };
  return Response.json(status);
}
