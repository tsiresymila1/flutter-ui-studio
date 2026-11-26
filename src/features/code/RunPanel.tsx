"use client";

import { Loader2, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { generateDart } from "@/core/codegen";
import type { ProjectDocument } from "@/core/document";
import { getAssetStore } from "@/features/projects/asset-service";
import { blobToBase64 } from "@/shared/base64";

type RunState = { status: "idle" | "setting-up" | "starting" | "ready" | "restarting" | "error"; url: string | null; log: string[]; error: string | null; flutter: string | null };

const LABEL: Record<RunState["status"], string> = {
  idle: "Stopped",
  "setting-up": "Setting up the project (first run takes a minute)…",
  starting: "Compiling…",
  ready: "Running",
  restarting: "Applying your changes…",
  error: "Problem",
};

type RunFile = { path: string; content?: string; base64?: string };

async function projectFiles(doc: ProjectDocument): Promise<RunFile[]> {
  const result = generateDart(doc, { project: true });
  const files: RunFile[] = result.files.filter((f) => f.path === "pubspec.yaml" || f.path.startsWith("lib/") || f.path.startsWith("test/")).map((f) => ({ path: f.path, content: f.content }));
  for (const asset of result.assets) {
    const blob = await getAssetStore().get(doc.id, asset.assetId).catch(() => null);
    if (blob) files.push({ path: asset.path, base64: await blobToBase64(blob) });
  }
  return files;
}

/** Whether the studio's own server can run Flutter (it answers only on localhost, so false when the studio is hosted). */
export async function localRunAvailable(): Promise<boolean> {
  try {
    const res = await fetch("/api/run", { cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Local Run: the studio's server runs your exported project with your own Flutter SDK (`flutter run -d web-server`) and this
 * panel shows it. While it is open, every change you make is written to the project and hot-restarted.
 */
export function RunPanel({ doc, onClose }: { doc: ProjectDocument; onClose: () => void }) {
  const [state, setState] = useState<RunState | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const docRef = useRef(doc);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);
  const sent = useRef<ProjectDocument | null>(null);

  const send = async () => {
    const current = docRef.current;
    sent.current = current;
    const res = await fetch("/api/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId: current.id, files: await projectFiles(current) }) });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    setProblem(res.ok ? null : (body.error ?? "Could not start"));
  };

  /* Start once, stop when the panel closes. */
  useEffect(() => {
    void send();
    return () => void fetch("/api/run", { method: "DELETE" }).catch(() => undefined);
  }, []);

  /* Poll progress. */
  useEffect(() => {
    const t = setInterval(() => {
      void fetch("/api/run", { cache: "no-store" })
        .then((r) => r.json() as Promise<RunState>)
        .then(setState)
        .catch(() => undefined);
    }, 1000);
    return () => clearInterval(t);
  }, []);

  /* Send changes after a short pause. */
  useEffect(() => {
    if (sent.current === doc) return;
    const t = setTimeout(() => void send(), 900);
    return () => clearTimeout(t);
  }, [doc]);

  const busy = !state || state.status === "setting-up" || state.status === "starting" || state.status === "restarting";
  const error = problem ?? (state?.status === "error" ? state.error : null);
  return (
    <aside aria-label="Local Run" className="fixed bottom-3 right-3 z-30 flex h-[min(780px,88vh)] w-[min(420px,94vw)] flex-col overflow-hidden rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] shadow-2xl">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--studio-border)] px-3 py-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Run</h2>
          <p role="status" className="flex items-center gap-1.5 truncate text-[11px] text-[var(--studio-muted)]">
            {busy && <Loader2 size={11} className="animate-spin" aria-hidden />}
            {state ? LABEL[state.status] : "Starting…"}
            {state?.flutter ? ` · ${state.flutter}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className="studio-btn studio-btn-border" onClick={() => setShowLog((v) => !v)}>
            {showLog ? "Hide log" : "Log"}
          </button>
          <button type="button" className="studio-btn studio-btn-border" title="Stop and rebuild from scratch" onClick={() => void fetch("/api/run", { method: "DELETE" }).then(() => send())}>
            <Square size={12} aria-hidden /> Restart
          </button>
          <button type="button" className="studio-btn studio-icon-btn" aria-label="Close Run" onClick={onClose}>
            <X size={15} aria-hidden />
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="border-b border-[var(--studio-border)] px-3 py-2 text-xs text-[var(--studio-danger)]">
          {error}
        </p>
      )}
      <div className="relative min-h-0 flex-1 bg-black/20">
        {state?.url ? <iframe title="Running Flutter app" src={state.url} className="h-full w-full border-0 bg-white" /> : <div className="grid h-full place-items-center px-6 text-center text-xs text-[var(--studio-muted)]">{error ? "Not running." : "The app appears here once Flutter has compiled it."}</div>}
      </div>
      {(showLog || error) && (
        <pre aria-label="Flutter log" className="max-h-40 overflow-auto border-t border-[var(--studio-border)] bg-black/30 p-2 font-mono text-[10px] leading-snug">
          {(state?.log ?? []).slice(-60).join("\n") || "No output yet."}
        </pre>
      )}
    </aside>
  );
}
