/** Builds a release APK on the server's Flutter builder container and returns it as a download. */
import { parseProject } from "@/core/document/validate";
import { buildDartExport } from "@/features/code/useDartExport";
import { createZip, type ZipEntry } from "@/shared/zip";
import type { ProjectDocument } from "@/core/document";

export const dynamic = "force-dynamic";
export const maxDuration = 600;

const BUILDER_URL = process.env.BUILDER_URL?.trim() || "http://builder:3100/build";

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
  const build = await fetch(BUILDER_URL, { method: "POST", body: zip as BodyInit }).catch(() => null);
  if (!build) return Response.json({ error: "The Flutter builder is not reachable (is the builder service running?)" }, { status: 502 });
  if (!build.ok) {
    const message = await build.text().catch(() => "Build failed");
    return Response.json({ error: message.slice(0, 4000) }, { status: 500 });
  }
  const apk = await build.arrayBuffer();
  return new Response(apk, {
    headers: { "Content-Type": "application/vnd.android.package-archive", "Content-Disposition": 'attachment; filename="app-release.apk"' },
  });
}
