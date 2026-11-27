"use client";

import { ChevronDown, ChevronUp, Loader2, RefreshCw, X, Zap } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { DeviceBody, DeviceOverlay, skinFor } from "@/features/canvas/DeviceSkin";
import { useBrightness, useCanvasScheme } from "@/features/canvas/useScheme";
import { SAFE_AREA } from "@/core/layout/constants";
import { useEditorStore } from "@/features/editor/store";
import { generateDart } from "@/core/codegen";
import { connectionSecrets, type ProjectDocument } from "@/core/document";
import { secretEnv } from "@/features/editor/connection-secrets";
import { getAssetStore } from "@/features/projects/asset-service";
import { blobToBase64 } from "@/shared/base64";
import { DEFAULT_RUNNER_URL, findRunTarget, forgetRunner, pairRunner, type RunTarget } from "./run-target";

const POS_KEY = "flutter-ui-studio.run-position";
type Pos = { x: number; y: number };

/**
 * Makes a fixed panel draggable by its header (the buttons inside keep working). The spot is remembered, kept inside the window,
 * and double-clicking the header puts the panel back in the bottom-right corner.
 */
function useDraggable() {
  const ref = useRef<HTMLElement>(null);
  const [pos, setPos] = useState<Pos | null>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(POS_KEY) ?? "null") as Pos | null;
      return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? v : null;
    } catch {
      return null;
    }
  });
  const drag = useRef<{ dx: number; dy: number; last?: Pos } | null>(null);
  const clamp = useCallback((p: Pos): Pos => {
    const el = ref.current;
    const w = el?.offsetWidth ?? 400;
    return { x: Math.min(Math.max(0, p.x), Math.max(0, window.innerWidth - w)), y: Math.min(Math.max(0, p.y), Math.max(0, window.innerHeight - 48)) };
  }, []);

  /* A smaller window must not leave the panel out of reach. */
  useEffect(() => {
    const onResize = () => setPos((p) => (p ? clamp(p) : p));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [clamp]);

  const handle = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      if (!drag.current) return;
      const next = clamp({ x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy });
      drag.current.last = next;
      setPos(next);
    },
    onPointerUp: () => {
      const last = drag.current?.last;
      drag.current = null;
      if (last) localStorage.setItem(POS_KEY, JSON.stringify(last)); // only when it actually moved (a plain click or double-click does not save)
    },
    onDoubleClick: (e: ReactPointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>) => {
      if ((e.target as HTMLElement).closest("button, a, input")) return;
      localStorage.removeItem(POS_KEY);
      setPos(null);
    },
    style: { cursor: "grab", touchAction: "none", userSelect: "none" } as CSSProperties,
    title: "Drag to move (double-click to put it back)",
  };
  const style: CSSProperties | undefined = pos ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" } : undefined;
  return { ref, handle, style };
}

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

type RunView = { startScreenId: string; brightness: "light" | "dark" };

async function projectFiles(doc: ProjectDocument, view: RunView): Promise<RunFile[]> {
  // The app opens on the screen being edited, in the canvas's light/dark, with the same status-bar and home-indicator insets.
  const result = generateDart(doc, { project: true, run: { insets: { top: SAFE_AREA.top, bottom: SAFE_AREA.bottom }, startScreenId: view.startScreenId, brightness: doc.theme.app ? view.brightness : undefined } });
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
/**
 * `hidden` hides the whole panel without stopping anything (the app keeps running and keeps its state); closing it (×) stops Flutter.
 */
export function RunPanel({ doc, onClose, hidden = false }: { doc: ProjectDocument; onClose: () => void; hidden?: boolean }) {
  const [target, setTarget] = useState<RunTarget | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void findRunTarget().then((t) => live && setTarget(t));
    return () => {
      live = false;
    };
  }, []);
  if (target === undefined) return <Shell onClose={onClose} hidden={hidden} subtitle="Looking for Flutter on this computer…" />;
  if (target === null) return <PairForm onClose={onClose} hidden={hidden} onPaired={() => void findRunTarget().then(setTarget)} />;
  return <Running doc={doc} target={target} hidden={hidden} onClose={onClose} onForget={() => { forgetRunner(); setTarget(null); }} />;
}

function Shell({ onClose, hidden, subtitle, children }: { onClose: () => void; hidden: boolean; subtitle: string; children?: React.ReactNode }) {
  const { ref, handle, style } = useDraggable();
  return (
    <aside ref={ref} style={style} aria-label="Local Run" hidden={hidden} className="fixed bottom-3 right-3 z-30 flex whitespace-normal w-[min(420px,94vw)] flex-col overflow-hidden rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] shadow-2xl data-[hidden=true]:hidden" data-hidden={hidden}>
      <div {...handle} className="flex items-center justify-between gap-2 border-b border-[var(--studio-border)] px-4 py-3">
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
function PairForm({ onClose, hidden, onPaired }: { onClose: () => void; hidden: boolean; onPaired: () => void }) {
  const [code, setCode] = useState("");
  const [url, setUrl] = useState(DEFAULT_RUNNER_URL);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const command = `curl -O ${typeof window === "undefined" ? "" : window.location.origin}/flutter-ui-studio-runner.dart\ndart flutter-ui-studio-runner.dart`;
  return (
    <Shell onClose={onClose} hidden={hidden} subtitle="Connect the Flutter on your computer">
      <form
        className="grid grid-cols-[minmax(0,1fr)] gap-3 p-4 text-xs"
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
        <div className="flex min-w-0 items-start gap-1">
          <pre className="min-w-0 flex-1 overflow-x-auto rounded border border-[var(--studio-border)] bg-black/30 p-2 font-mono text-[10px] leading-snug" aria-label="Runner commands">{command}</pre>
          <button type="button" className="studio-btn studio-btn-border shrink-0" onClick={() => void navigator.clipboard.writeText(command)}>
            Copy
          </button>
        </div>
        <label className="grid gap-1">
          <span className="text-[var(--studio-muted)]">Pairing code</span>
          <input className="studio-input h-9 px-3 font-mono" aria-label="Pairing code" placeholder="1234-abcd" value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
        </label>
        <label className="grid gap-1">
          <span className="text-[var(--studio-muted)]">Runner address</span>
          <input className="studio-input h-9 px-3 font-mono" aria-label="Runner address" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        {error && (
          <p role="alert" className="text-[var(--studio-danger)]">
            {error}
          </p>
        )}
        <button type="submit" className="studio-btn studio-btn-border h-9 justify-center" disabled={busy || code.trim() === ""}>
          {busy ? "Connecting…" : "Connect"}
        </button>
        <p className="text-[11px] text-[var(--studio-muted)]">Chrome, Edge and Firefox let an online page reach your own computer. Safari does not: use DartPad there.</p>
      </form>
    </Shell>
  );
}

function Running({ doc, target, hidden, onClose, onForget }: { doc: ProjectDocument; target: RunTarget; hidden: boolean; onClose: () => void; onForget: () => void }) {
  const [state, setState] = useState<RunState | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const { ref, handle, style } = useDraggable();
  const [showLog, setShowLog] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const docRef = useRef(doc);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);
  const activeScreenId = useEditorStore((s) => s.activeScreenId);
  const brightness = useBrightness(doc.theme);
  const scheme = useCanvasScheme(doc.theme);
  const screen = doc.screens.find((s) => s.id === activeScreenId) ?? doc.screens[0];
  const viewRef = useRef<RunView>({ startScreenId: screen.id, brightness });
  useEffect(() => {
    viewRef.current = { startScreenId: screen.id, brightness };
  }, [screen.id, brightness]);
  const sent = useRef<{ doc: ProjectDocument; view: string } | null>(null);
  const viewKey = `${screen.id}:${brightness}`;

  const send = async () => {
    const current = docRef.current;
    const view = viewRef.current;
    sent.current = { doc: current, view: `${view.startScreenId}:${view.brightness}` };
    const res = await fetch(target.base, { method: "POST", headers: { "Content-Type": "application/json", ...target.headers }, body: JSON.stringify({ projectId: current.id, files: await projectFiles(current, view), env: secretEnv(current.id, connectionSecrets(current).map((s) => s.key)) }) });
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
    if (sent.current?.doc === doc && sent.current.view === viewKey) return;
    const t = setTimeout(() => void send(), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, viewKey]);

  /* The phone is drawn at the screen's real size and scaled down to fit the panel. */
  const frameRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.8);
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const fit = () => {
      const r = el.getBoundingClientRect();
      setScale(Math.max(0.2, Math.min(1, (r.width - 48) / screen.width, (r.height - 48) / screen.height)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [screen.width, screen.height]);
  const skin = skinFor(screen.width, screen.height);
  const bar = screen.scaffold?.statusBar;
  const statusColor = bar?.icons === "light" ? "#FFFFFF" : bar?.icons === "dark" ? "#000000" : scheme.onSurface;

  /** Hot reload / hot restart on demand (the changes themselves are applied automatically after every edit). */
  const act = async (kind: "reload" | "restart") => {
    const res = await fetch(`${target.base}?action=${kind}`, { method: "POST", headers: target.headers }).catch(() => null);
    const body = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
    setProblem(res?.ok ? null : (body?.error ?? "Could not reach the runner"));
  };
  const ready = state?.status === "ready";
  const busy = !state || state.status === "setting-up" || state.status === "starting" || state.status === "restarting";
  const error = problem ?? (state?.status === "error" ? state.error : null);
  return (
    <aside
      ref={ref}
      style={style}
      aria-label="Local Run"
      hidden={hidden}
      data-hidden={hidden}
      className={`fixed bottom-3 right-3 z-30 flex whitespace-normal w-[min(470px,94vw)] flex-col overflow-hidden rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] shadow-2xl data-[hidden=true]:hidden ${collapsed ? "" : "h-[min(920px,92vh)]"}`}
    >
      <div {...handle} className="flex items-center justify-between gap-2 px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Run</h2>
          <p role="status" className="flex items-center gap-1.5 truncate text-[11px] text-[var(--studio-muted)]">
            {busy && <Loader2 size={11} className="animate-spin" aria-hidden />}
            {state ? LABEL[state.status] : "Starting…"}
            {state?.flutter ? ` · ${/^Flutter\s+\S+/.exec(state.flutter)?.[0] ?? state.flutter}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className="studio-btn studio-icon-btn" aria-label={collapsed ? "Expand Run" : "Collapse Run"} aria-expanded={!collapsed} title={collapsed ? "Expand" : "Collapse (keeps running)"} onClick={() => setCollapsed((v) => !v)}>
            {collapsed ? <ChevronUp size={15} aria-hidden /> : <ChevronDown size={15} aria-hidden />}
          </button>
          <button type="button" className="studio-btn studio-icon-btn" aria-label="Stop and close Run" title="Stop Flutter and close" onClick={onClose}>
            <X size={15} aria-hidden />
          </button>
        </div>
      </div>
      {!collapsed && (
        <div className="flex flex-wrap items-center gap-1.5 border-y border-[var(--studio-border)] px-4 py-2">
          <button type="button" className="studio-btn studio-btn-border" disabled={!ready} title="Apply your changes without losing the screen or state (r)" onClick={() => void act("reload")}>
            <Zap size={12} aria-hidden /> Hot reload
          </button>
          <button type="button" className="studio-btn studio-btn-border" disabled={!ready} title="Restart the app from its first screen (R)" onClick={() => void act("restart")}>
            <RefreshCw size={12} aria-hidden /> Hot restart
          </button>
          <button type="button" className="studio-btn studio-btn-border" title="Stop Flutter and build everything again" onClick={() => void fetch(target.base, { method: "DELETE", headers: target.headers }).then(() => send())}>
            Rebuild
          </button>
          <span className="flex-1" />
          <button type="button" className="studio-btn studio-btn-border" onClick={() => setShowLog((v) => !v)}>
            {showLog ? "Hide log" : "Log"}
          </button>
          {target.kind === "runner" && (
            <button type="button" className="studio-btn studio-btn-border" title="Forget the paired runner" onClick={onForget}>
              Unpair
            </button>
          )}
        </div>
      )}
      <div hidden={collapsed} className={collapsed ? undefined : "flex min-h-0 flex-1 flex-col"}>
      {error && (
        <p role="alert" className="border-b border-[var(--studio-border)] px-4 py-2 text-xs text-[var(--studio-danger)]">
          {error}
        </p>
      )}
      <div ref={frameRef} className="relative grid min-h-0 flex-1 place-items-center overflow-hidden bg-black/20" data-testid="run-frame">
        <div style={{ width: screen.width * scale, height: screen.height * scale, position: "relative" }}>
          <div style={{ position: "absolute", left: 0, top: 0, width: screen.width, height: screen.height, transform: `scale(${scale})`, transformOrigin: "0 0" }}>
            <DeviceBody skin={skin} width={screen.width} height={screen.height} />
            <div style={{ position: "absolute", inset: 0, borderRadius: skin.screenRadius, overflow: "hidden", background: scheme.surface }}>
              {state?.url ? (
                <iframe title="Running Flutter app" src={state.url} style={{ width: screen.width, height: screen.height, border: 0, background: "transparent" }} />
              ) : (
                <div className="grid h-full place-items-center px-6 text-center text-xs" style={{ color: scheme.onSurface }}>
                  {error ? "Not running." : "The app appears here once Flutter has compiled it."}
                </div>
              )}
              <DeviceOverlay skin={skin} color={statusColor} />
            </div>
          </div>
        </div>
      </div>
      {(showLog || error) && (
        <pre aria-label="Flutter log" className="max-h-40 overflow-auto border-t border-[var(--studio-border)] bg-black/30 p-2 font-mono text-[10px] leading-snug">
          {(state?.log ?? []).slice(-60).join("\n") || "No output yet."}
        </pre>
      )}
      </div>
    </aside>
  );
}
