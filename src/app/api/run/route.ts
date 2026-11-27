import { action, detectFlutter, getState, parseEnv, run, stop, type RunFile } from "@/server/flutter-runner";

export const dynamic = "force-dynamic";

/** Local Run: needs Flutter on the machine that runs the studio, so it only answers loopback requests. */
function isLocal(request: Request): boolean {
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  const origin = request.headers.get("origin");
  const originHost = origin ? new URL(origin).hostname : host;
  const loopback = (h: string) => h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1";
  return loopback(host) && loopback(originHost);
}
const refuse = () => Response.json({ error: "Local Run only works when the studio runs on your own machine (localhost)." }, { status: 403 });

export async function GET(request: Request): Promise<Response> {
  if (!isLocal(request)) return refuse();
  const state = getState();
  if (state.flutter === null && new URL(request.url).searchParams.get("detect") === "1") await detectFlutter();
  return Response.json(getState());
}

export async function POST(request: Request): Promise<Response> {
  if (!isLocal(request)) return refuse();
  const kind = new URL(request.url).searchParams.get("action");
  if (kind !== null) {
    if (kind !== "reload" && kind !== "restart") return Response.json({ error: "Unknown action" }, { status: 400 });
    return action(kind) ? Response.json({ started: true }) : Response.json({ error: "The app is not running yet." }, { status: 409 });
  }
  const body = (await request.json().catch(() => null)) as { projectId?: string; files?: RunFile[]; env?: unknown } | null;
  if (!body || typeof body.projectId !== "string" || !Array.isArray(body.files)) return Response.json({ error: "Bad request" }, { status: 400 });
  const env = parseEnv(body.env);
  if (!env) return Response.json({ error: "Bad environment values" }, { status: 400 });
  if (getState().flutter === null && (await detectFlutter()) === null) {
    return Response.json({ error: "Flutter was not found. Install it (flutter.dev) or set FLUTTER_BIN to the flutter executable, then restart the studio." }, { status: 424 });
  }
  void run(body.files, body.projectId, env); // long: the client polls GET for progress
  return Response.json({ started: true });
}

export async function DELETE(request: Request): Promise<Response> {
  if (!isLocal(request)) return refuse();
  await stop();
  return Response.json(getState());
}
