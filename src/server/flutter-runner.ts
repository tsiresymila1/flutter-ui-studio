import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";

/**
 * Runs the exported project with the developer's own Flutter SDK (`flutter run -d web-server`) and hot-restarts it when the
 * files change, like FlutterFlow's Local Run. Local-only on purpose: it executes `flutter` and writes to a temp folder, so the
 * API refuses anything that is not loopback. One project at a time, kept in memory (run as a single Node process).
 */
export type RunStatus = "idle" | "setting-up" | "starting" | "ready" | "restarting" | "error";
export type RunState = { status: RunStatus; url: string | null; log: string[]; error: string | null; flutter: string | null };
export type RunFile = { path: string; content?: string; base64?: string };
/** Values for `--dart-define` (secret headers of the connections). Held in memory only. */
export type RunEnv = Record<string, string>;
const ENV_KEY = /^[A-Z][A-Z0-9_]{0,79}$/;
/** The env of a request, or `null` when it is malformed. */
export function parseEnv(value: unknown): RunEnv | null {
  if (value === undefined) return {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > 40) return null;
  const out: RunEnv = {};
  for (const [k, v] of entries) {
    if (!ENV_KEY.test(k) || typeof v !== "string" || v.length > 2000 || /[\0\r\n]/.test(v)) return null;
    out[k] = v;
  }
  return out;
}

const MAX_FILES = 400;
const MAX_BYTES = 40 * 1024 * 1024;
const LOG_LINES = 200;
const SETUP_STEP_MS = 5 * 60 * 1000;

type Runner = {
  state: RunState;
  proc: ChildProcessWithoutNullStreams | null;
  dir: string | null;
  pubspecHash: string;
  /** Hash of the `--dart-define` values the app was started with: a change needs a full restart (they are compile-time constants). */
  envHash: string;
  busy: Promise<void>;
};
const runner: Runner = ((globalThis as { __flutterRunner?: Runner }).__flutterRunner ??= {
  state: { status: "idle", url: null, log: [], error: null, flutter: null },
  proc: null,
  dir: null,
  pubspecHash: "",
  envHash: "",
  busy: Promise.resolve(),
});

export const flutterBin = (): string => process.env.FLUTTER_BIN?.trim() || "flutter";

const push = (line: string) => {
  const clean = line.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "").trimEnd();
  if (!clean) return;
  runner.state.log.push(clean);
  if (runner.state.log.length > LOG_LINES) runner.state.log.splice(0, runner.state.log.length - LOG_LINES);
};

/** A safe relative path below the project folder, or null. */
export function safeRelative(p: string): string | null {
  const normal = path.posix.normalize(p.replace(/\\/g, "/"));
  if (!normal || normal.startsWith("/") || normal.startsWith("..") || normal.includes("\0")) return null;
  if (normal !== "pubspec.yaml" && !normal.startsWith("lib/") && !normal.startsWith("assets/") && !normal.startsWith("test/")) return null;
  return normal;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

/** Runs a command to completion, streaming its output into the log. */
function exec(cmd: string, args: string[], cwd: string): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env: process.env });
    const timer = setTimeout(() => child.kill(), SETUP_STEP_MS);
    child.stdout.on("data", (d: Buffer) => d.toString().split("\n").forEach(push));
    child.stderr.on("data", (d: Buffer) => d.toString().split("\n").forEach(push));
    child.on("error", (e) => {
      push(`Cannot run ${cmd}: ${e.message}`);
      clearTimeout(timer);
      resolve(-1);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code ?? -1);
    });
  });
}

export const getState = (): RunState => ({ ...runner.state, log: [...runner.state.log] });

export async function stop(): Promise<void> {
  const proc = runner.proc;
  runner.proc = null;
  if (proc && !proc.killed) {
    proc.stdin.write("q\n");
    setTimeout(() => proc.kill("SIGTERM"), 1500);
  }
  runner.state = { ...runner.state, status: "idle", url: null };
}

/**
 * Files whose change can be shown by a hot *reload* (the widgets' `build` methods run again, state and route are kept).
 * Anything else (router, state, `main`, the actions) is built once at startup, so it needs a hot *restart*.
 */
export const isReloadSafe = (rel: string): boolean => /^lib\/features\/[^/]+\/presentation\//.test(rel) || /^lib\/shared\/widgets\//.test(rel) || rel === "lib/core/theme/app_theme.dart" || rel === "lib/core/theme/app_tokens.dart" || rel === "lib/app.dart";

/** Writes the project; returns the paths whose content changed (new, edited or removed). */
async function writeProject(dir: string, files: RunFile[]): Promise<string[]> {
  const wanted = new Set<string>();
  const changed: string[] = [];
  for (const f of files) {
    const rel = safeRelative(f.path);
    if (!rel) continue;
    wanted.add(rel);
    const target = path.join(dir, rel);
    await mkdir(path.dirname(target), { recursive: true });
    const data = f.base64 !== undefined ? Buffer.from(f.base64, "base64") : Buffer.from(f.content ?? "");
    const before = await readFile(target).catch(() => null);
    if (before === null || !before.equals(data)) {
      changed.push(rel);
      await writeFile(target, data);
    }
  }
  // The pubspec lists `assets/images/`: Flutter refuses to start when the folder is missing (an image whose bytes are gone).
  await mkdir(path.join(dir, "assets", "images"), { recursive: true });
  // Files of the previous run that are gone now must go too (a deleted screen would otherwise still compile).
  const stale = async (sub: string) => {
    const root = path.join(dir, sub);
    if (!existsSync(root)) return;
    for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const rel = path.posix.join(sub, path.relative(root, path.join(entry.parentPath, entry.name)).replace(/\\/g, "/"));
      if (!wanted.has(rel)) {
        await rm(path.join(dir, rel), { force: true });
        changed.push(rel);
      }
    }
  };
  await stale("lib");
  await stale("assets");
  return changed;
}

function attach(proc: ChildProcessWithoutNullStreams, port: number): void {
  const onLine = (line: string) => {
    push(line);
    if (/is being served at|lib\/main\.dart is being served/i.test(line) && runner.state.status !== "ready") {
      runner.state.url = `http://localhost:${port}`;
      runner.state.status = "ready";
    }
    if (/Performing hot (restart|reload)\.\.\.\s+\d+ms|Hot restart (was )?performed|Restarted application|Reloaded application|Reloaded \d+ of/i.test(line) && runner.state.status === "restarting") runner.state.status = "ready";
    // The reload was refused (a changed class kind, a new field…): restart instead.
    if (/hot reload (was )?rejected|reload rejected|Try performing a hot restart/i.test(line) && runner.proc === proc) {
      push("Hot reload was not possible; restarting the app…");
      proc.stdin.write("R\n");
    }
  };
  let carry = "";
  const feed = (d: Buffer) => {
    const parts = (carry + d.toString()).split("\n");
    carry = parts.pop() ?? "";
    parts.forEach(onLine);
  };
  proc.stdout.on("data", feed);
  proc.stderr.on("data", feed);
  proc.on("error", (e) => {
    runner.state.status = "error";
    runner.state.error = `Cannot start Flutter: ${e.message}. Install Flutter or set FLUTTER_BIN to the flutter executable.`;
  });
  proc.on("close", (code) => {
    if (runner.proc === proc) {
      runner.proc = null;
      if (runner.state.status !== "idle") {
        runner.state.status = "error";
        runner.state.error = runner.state.error ?? `Flutter stopped (exit ${code ?? "?"}). See the log.`;
      }
    }
  });
}

async function start(dir: string, env: RunEnv): Promise<void> {
  const port = await freePort();
  runner.state = { ...runner.state, status: "starting", url: null, error: null };
  const proc = spawn(flutterBin(), ["run", "-d", "web-server", "--web-hostname", "localhost", "--web-port", String(port), "--no-pub", ...Object.entries(env).map(([k, v]) => `--dart-define=${k}=${v}`)], { cwd: dir, env: process.env });
  runner.proc = proc;
  attach(proc, port);
}

async function runExclusive(files: RunFile[], projectKey: string, env: RunEnv): Promise<void> {
  if (files.length > MAX_FILES) throw new Error("Too many files");
  let total = 0;
  for (const f of files) total += (f.content?.length ?? 0) + (f.base64?.length ?? 0);
  if (total > MAX_BYTES) throw new Error("Project too large");
  const dir = path.join(os.tmpdir(), "flutter-ui-studio-run", createHash("sha1").update(projectKey).digest("hex").slice(0, 12));
  const sameProject = runner.dir === dir;
  if (!sameProject) await stop();
  runner.dir = dir;
  await mkdir(dir, { recursive: true });
  const changed = await writeProject(dir, files);
  const pubspec = files.find((f) => f.path === "pubspec.yaml")?.content ?? "";
  const pubHash = createHash("sha1").update(pubspec).digest("hex");
  const envHash = createHash("sha1").update(JSON.stringify(Object.entries(env).sort())).digest("hex");

  if (runner.proc && sameProject && pubHash === runner.pubspecHash && envHash === runner.envHash) {
    // Same dependencies: hot restart the running app (a restart, not a reload: state classes and routes may have changed).
    if (changed.length === 0) return; // identical project: nothing to apply
    runner.state = { ...runner.state, status: "restarting", error: null };
    runner.proc.stdin.write(changed.every(isReloadSafe) ? "r\n" : "R\n");
    return;
  }

  await stop();
  runner.state = { status: "setting-up", url: null, log: [], error: null, flutter: runner.state.flutter };
  const name = (/^name:\s*(\S+)/m.exec(pubspec)?.[1] ?? "studio_app").replace(/[^a-z0-9_]/g, "_");
  if (!existsSync(path.join(dir, "web"))) {
    const created = await exec(flutterBin(), ["create", ".", "--platforms=web", "--project-name", name, "--no-pub", "--overwrite"], dir);
    // `flutter create` rewrites pubspec/lib/main: put ours back on top.
    await writeProject(dir, files);
    if (created !== 0) {
      runner.state = { ...runner.state, status: "error", error: created === -1 ? `Cannot run Flutter. Install it, or set FLUTTER_BIN to the flutter executable.` : "flutter create failed. See the log." };
      return;
    }
  }
  const got = await exec(flutterBin(), ["pub", "get"], dir);
  if (got !== 0) {
    runner.state = { ...runner.state, status: "error", error: "flutter pub get failed. See the log." };
    return;
  }
  runner.pubspecHash = pubHash;
  runner.envHash = envHash;
  await start(dir, env);
}

/** Writes the project and (re)starts or hot-restarts the app. Calls are queued so two saves never overlap. */
export function run(files: RunFile[], projectKey: string, env: RunEnv = {}): Promise<void> {
  runner.busy = runner.busy.then(() => runExclusive(files, projectKey, env)).catch((e: unknown) => {
    runner.state = { ...runner.state, status: "error", error: e instanceof Error ? e.message : String(e) };
  });
  return runner.busy;
}

/** Hot reload (`reload`) or hot restart (`restart`) of the running app, on request. False when nothing is running. */
export function action(kind: "reload" | "restart"): boolean {
  const proc = runner.proc;
  if (!proc || runner.state.status === "starting" || runner.state.status === "setting-up") return false;
  runner.state = { ...runner.state, status: "restarting", error: null };
  proc.stdin.write(kind === "reload" ? "r\n" : "R\n");
  return true;
}

export async function detectFlutter(): Promise<string | null> {
  const lines: string[] = [];
  const code = await new Promise<number>((resolve) => {
    const child = spawn(flutterBin(), ["--version"], { env: process.env });
    child.stdout.on("data", (d: Buffer) => lines.push(...d.toString().split("\n")));
    child.on("error", () => resolve(-1));
    child.on("close", (c) => resolve(c ?? -1));
  });
  const version = code === 0 ? (lines.find((l) => l.startsWith("Flutter")) ?? "Flutter") : null;
  runner.state.flutter = version;
  return version;
}
