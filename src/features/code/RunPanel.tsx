"use client";

import { Loader2, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { generateDart } from "@/core/codegen";
import type { ProjectDocument } from "@/core/document";
import { getAssetStore } from "@/features/projects/asset-service";
import { blobToBase64 } from "@/shared/base64";
import { DEFAULT_RUNNER_URL, findRunTarget, forgetRunner, pairRunner, type RunTarget } from "./run-target";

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


/**
 * Local Run: the studio's server runs your exported project with your own Flutter SDK (`flutter run -d web-server`) and this
 * panel shows it. While it is open, every change you make is written to the project and hot-restarted.
 */
export function RunPanel({ doc, onClose }: { doc: ProjectDocument; onClose: () => void }) {
  const [target, setTarget] = useState<RunTarget | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void findRunTarget().then((t) => live && setTarget(t));
    return () => {
      live = false;
    };
  }, []);
  if (target === undefined) return <Shell onClose={onClose} subtitle="Looking for Flutter on this computer…" />;
  if (target === null) return <PairForm onClose={onClose} onPaired={() => void findRunTarget().then(setTarget)} />;
  return <Running doc={doc} target={target} onClose={onClose} onForget={() => { forgetRunner(); setTarget(null); }} />;
}

function Shell({ onClose, subtitle, children }: { onClose: () => void; subtitle: string; children?: React.ReactNode }) {
  return (
    <aside aria-label="Local Run" className="fixed bottom-3 right-3 z-30 flex w-[min(420px,94vw)] flex-col overflow-hidden rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] shadow-2xl">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--studio-border)] px-3 py-2">
        <div>
          <h2 className="text-sm font-semibold">Run</h2>
          <p role="status" className="text-[11px] text-[var(--studio-muted)]">{subtitle}</p>
        </div>
        <button type="button" className="studio-btn studio-icon-btn" aria-label="Close Run" onClick={onClose}>
          <X size={15} aria-hidden />
        </button>
      </div>
      {children}
    </aside>
  );
}

/** Hosted studio with no runner yet: how to start one, and where to paste its pairing code. */
function PairForm({ onClose, onPaired }: { onClose: () => void; onPaired: () => void }) {
  const [code, setCode] = useState("");
  const [url, setUrl] = useState(DEFAULT_RUNNER_URL);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const command = `curl -O ${typeof window === "undefined" ? "" : window.location.origin}/flutter-ui-studio-runner.dart\ndart flutter-ui-studio-runner.dart`;
  return (
    <Shell onClose={onClose} subtitle="Connect the Flutter on your computer">
      <form
        className="grid gap-2 p-3 text-xs"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          void pairRunner(url, code).then((err) => {
            setBusy(false);
            setError(err);
            if (!err) onPaired();
          });
        }}
      >
        <p className="text-[var(--studio-muted)]">This studio is online, so it cannot run Flutter itself. On your computer (Flutter installed), run these two commands in a terminal: the runner prints a pairing code. Paste it here.</p>
        <div className="flex items-start gap-1">
          <pre className="min-w-0 flex-1 overflow-x-auto rounded border border-[var(--studio-border)] bg-black/30 p-2 font-mono text-[10px] leading-snug" aria-label="Runner commands">{command}</pre>
          <button type="button" className="studio-btn studio-btn-border shrink-0" onClick={() => void navigator.clipboard.writeText(command)}>
            Copy
          </button>
        </div>
        <label className="grid gap-1">
          <span className="text-[var(--studio-muted)]">Pairing code</span>
          <input className="studio-input font-mono" aria-label="Pairing code" placeholder="1234-abcd" value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
        </label>
        <label className="grid gap-1">
          <span className="text-[var(--studio-muted)]">Runner address</span>
          <input className="studio-input font-mono" aria-label="Runner address" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        {error && (
          <p role="alert" className="text-[var(--studio-danger)]">
            {error}
          </p>
        )}
        <button type="submit" className="studio-btn studio-btn-border justify-center" disabled={busy || code.trim() === ""}>
          {busy ? "Connecting…" : "Connect"}
        </button>
        <p className="text-[11px] text-[var(--studio-muted)]">Chrome, Edge and Firefox let an online page reach your own computer. Safari does not: use DartPad there.</p>
      </form>
    </Shell>
  );
}

function Running({ doc, target, onClose, onForget }: { doc: ProjectDocument; target: RunTarget; onClose: () => void; onForget: () => void }) {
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
    const res = await fetch(target.base, { method: "POST", headers: { "Content-Type": "application/json", ...target.headers }, body: JSON.stringify({ projectId: current.id, files: await projectFiles(current) }) });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    setProblem(res.ok ? null : (body.error ?? "Could not start"));
  };

  /* Start once, stop when the panel closes. */
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const started = useRef(false);
  useEffect(() => {
    // React's dev double-mount closes and reopens the panel at once: a stop is delayed so the reopening can cancel it.
    if (stopTimer.current) clearTimeout(stopTimer.current);
    if (!started.current) {
      started.current = true;
      void send();
    }
    return () => {
      stopTimer.current = setTimeout(() => {
        started.current = false;
        void fetch(target.base, { method: "DELETE", headers: target.headers }).catch(() => undefined);
      }, 400);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Poll progress. */
  useEffect(() => {
    const t = setInterval(() => {
      void fetch(target.base, { headers: target.headers, cache: "no-store" })
        .then((r) => r.json() as Promise<RunState>)
        .then(setState)
        .catch(() => undefined);
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Send changes after a short pause. */
  useEffect(() => {
    if (sent.current === doc) return;
    const t = setTimeout(() => void send(), 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
          <button type="button" className="studio-btn studio-btn-border" title="Stop and rebuild from scratch" onClick={() => void fetch(target.base, { method: "DELETE", headers: target.headers }).then(() => send())}>
            <Square size={12} aria-hidden /> Restart
          </button>
          {target.kind === "runner" && (
            <button type="button" className="studio-btn studio-btn-border" title="Forget the paired runner" onClick={onForget}>
              Unpair
            </button>
          )}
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
