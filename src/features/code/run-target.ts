/**
 * Where Local Run lives. On a studio running on your own machine, its own `/api/run`. On a hosted studio, a runner you start
 * yourself (`dart flutter-ui-studio-runner.dart`, a file the studio serves) on `127.0.0.1:4455`, paired with the code it prints and remembered in this browser.
 */
export type RunTarget = { base: string; headers: Record<string, string>; kind: "same-origin" | "runner" };

const KEY = "flutter-ui-studio.runner";
export const DEFAULT_RUNNER_URL = "http://127.0.0.1:4455";

type Saved = { url: string; code: string };
export function savedRunner(): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    return v && typeof v.url === "string" && typeof v.code === "string" ? v : null;
  } catch {
    return null;
  }
}
export const saveRunner = (v: Saved): void => localStorage.setItem(KEY, JSON.stringify(v));
export const forgetRunner = (): void => localStorage.removeItem(KEY);

const sameOrigin: RunTarget = { base: "/api/run", headers: {}, kind: "same-origin" };

/** The runner for a saved pairing (does not check that it answers). */
export function runnerTarget(saved: Saved): RunTarget {
  return { base: `${saved.url.replace(/\/$/, "")}/run`, headers: { Authorization: `Bearer ${saved.code}` }, kind: "runner" };
}

async function answers(target: RunTarget): Promise<boolean> {
  try {
    return (await fetch(target.base, { headers: target.headers, cache: "no-store" })).ok;
  } catch {
    return false;
  }
}

/** Own server first, then a paired runner; null when neither answers (the studio then offers the pairing form). */
export async function findRunTarget(): Promise<RunTarget | null> {
  if (await answers(sameOrigin)) return sameOrigin;
  const saved = savedRunner();
  if (saved) {
    const t = runnerTarget(saved);
    if (await answers(t)) return t;
  }
  return null;
}

/** Pairs with a runner: checks the code against it and remembers it. Returns an error message, or null when paired. */
export async function pairRunner(url: string, code: string): Promise<string | null> {
  const base = url.trim().replace(/\/$/, "") || DEFAULT_RUNNER_URL;
  try {
    const ping = await fetch(`${base}/ping`, { cache: "no-store" });
    if (!ping.ok) return "That address is not a Flutter UI Studio runner.";
  } catch {
    return "Cannot reach the runner. Start it on your computer with `dart flutter-ui-studio-runner.dart`, then try again.";
  }
  const saved = { url: base, code: code.trim() };
  const res = await fetch(runnerTarget(saved).base, { headers: runnerTarget(saved).headers, cache: "no-store" }).catch(() => null);
  if (!res) return "Cannot reach the runner.";
  if (res.status === 401) return "Wrong pairing code. Copy the code printed by the runner.";
  if (!res.ok) return "The runner answered with an error.";
  saveRunner(saved);
  return null;
}
