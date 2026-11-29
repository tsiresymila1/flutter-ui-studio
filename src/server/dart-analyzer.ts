import { spawn } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/** One diagnostic of `flutter analyze --machine`, in Monaco-friendly form. */
export type AnalysisDiagnostic = { path: string; line: number; column: number; severity: "error" | "warning" | "info"; message: string };
export type AnalysisFile = { path: string; content: string };

const SAFE_PATH = /^[A-Za-z0-9_.\-/]+$/;

/** Parses the JSON-lines output of `dart analyze --machine` / `flutter analyze --machine`. */
export function parseMachineOutput(output: string): AnalysisDiagnostic[] {
  const out: AnalysisDiagnostic[] = [];
  for (const line of output.split("\n")) {
    if (!line.trim().startsWith("{")) continue;
    try {
      const event = JSON.parse(line) as {
        event?: string;
        diagnostic?: { category?: string; problemMessage?: string; location?: { file?: string; range?: { start?: { line?: number; column?: number } } } };
      };
      if (event.event !== "diagnostic" || !event.diagnostic || !event.diagnostic.location) continue;
      const category = event.diagnostic.category?.toUpperCase() ?? "INFO";
      const severity = category === "ERROR" ? "error" : category === "WARNING" ? "warning" : "info";
      const start = event.diagnostic.location.range?.start;
      out.push({
        path: event.diagnostic.location.file ?? "",
        line: typeof start?.line === "number" ? start.line + 1 : 1,
        column: typeof start?.column === "number" ? start.column + 1 : 1,
        severity,
        message: event.diagnostic.problemMessage ?? "Dart diagnostic",
      });
    } catch {
      // A truncated line is not a diagnostic.
    }
  }
  return out;
}

function run(executable: string, args: string[], cwd: string, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd, env: { ...process.env, PUB_ENVIRONMENT: "studio-analysis" } });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", () => {
      clearTimeout(timer);
      resolve(stdout + (stdout ? "" : stderr));
    });
  });
}

/**
 * Writes the generated project to a temporary folder and runs the real Flutter analyzer there. Local-only: it executes
 * `flutter pub get` (dependency resolution) and `flutter analyze`. The caller must refuse non-loopback requests.
 */
export async function analyzeProject(files: readonly AnalysisFile[], flutterBin = process.env.FLUTTER_BIN?.trim() || "flutter"): Promise<{ diagnostics: AnalysisDiagnostic[]; error?: string }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "studio-analyze-"));
  try {
    for (const file of files) {
      if (!SAFE_PATH.test(file.path) || file.path.includes("..") || file.content.length > 2_000_000) continue;
      const target = path.join(dir, file.path);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, file.content);
    }
    if (!files.some((f) => f.path === "pubspec.yaml")) return { diagnostics: [], error: "The project has no pubspec.yaml" };
    await run(flutterBin, ["pub", "get", "--offline"], dir, 120_000).catch(() => undefined);
    const output = await run(flutterBin, ["analyze", "--machine"], dir, 120_000);
    return { diagnostics: parseMachineOutput(output) };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
