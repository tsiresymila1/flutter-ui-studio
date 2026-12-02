"use client";

import { Check, Copy, Users, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { useCollab, type Peer } from "./useCollab";

/** Share the current project with other studios in real time (Yjs CRDT). */
export function CollabDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const doc = useEditorStore(selectDoc);
  const loadProject = useEditorStore((s) => s.loadProject);
  const [name, setName] = useState(() => `Editor ${Math.floor(Math.random() * 90 + 10)}`);
  const [room, setRoom] = useState<string | null>(() =>
    typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("room") : null);
  const [copied, setCopied] = useState(false);
  const [applied, setApplied] = useState(0);

  const link = useMemo(() => (room ? `${window.location.origin}/?room=${encodeURIComponent(room)}` : ""), [room]);
  const { peers, connected, broadcast, onRemoteChange } = useCollab(room, doc, name);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  useEffect(() => onRemoteChange((remote) => {
    loadProject(remote);
    setApplied((n) => n + 1);
  }), [onRemoteChange, loadProject]);

  useEffect(() => {
    if (room && connected) broadcast(doc);
    // Intentionally broadcast only on doc identity changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, room, connected]);

  const start = () => setRoom(`studio-${Math.random().toString(36).slice(2, 10)}`);

  return (
    <dialog ref={ref} aria-labelledby="collab-title" className="m-auto w-[min(480px,92vw)] rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-0 text-[var(--studio-text)] backdrop:bg-black/60" onClose={onClose}>
      <div className="flex items-center justify-between border-b border-[var(--studio-border)] px-4 py-3">
        <h2 id="collab-title" className="flex items-center gap-2 text-sm font-semibold"><Users size={15} aria-hidden /> Real-time collaboration</h2>
        <button type="button" className="studio-btn studio-icon-btn" aria-label="Close collaboration dialog" onClick={onClose}><X size={15} aria-hidden /></button>
      </div>
      <div className="grid gap-3 p-4 text-xs">
        <label className="grid gap-0.5 text-[var(--studio-muted)]">
          Your display name
          <input className="studio-input h-8 text-xs" aria-label="Your display name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {!room ? (
          <button type="button" className="studio-btn studio-btn-primary h-8 justify-center" onClick={start}>Start a shared session</button>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded bg-[var(--studio-bg)] p-2 text-[10px]">{link}</code>
              <button type="button" className="studio-btn studio-btn-border h-8 shrink-0" onClick={() => { void navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); }}>
                {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />} {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <span aria-hidden className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-500" : "bg-amber-500 animate-pulse"}`} />
              <span className="text-[11px] text-[var(--studio-muted)]">{connected ? "Connected" : "Connecting…"} · {peers.length} editors</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {peers.map((p: Peer) => (
                <span key={p.id} className="flex items-center gap-1 rounded-full border border-[var(--studio-border)] px-2 py-0.5 text-[10px]">
                  <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: p.color }} /> {p.name}
                </span>
              ))}
            </div>
            {applied > 0 && <p className="text-[10px] text-emerald-500">{applied} remote update{applied === 1 ? "" : "s"} applied.</p>}
            <p className="text-[10px] leading-relaxed text-[var(--studio-muted)]">
              Changes from any editor are broadcast to the room. The last change wins for a given field.
            </p>
          </>
        )}
      </div>
    </dialog>
  );
}
