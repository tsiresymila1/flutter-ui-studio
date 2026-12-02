"use client";

import { Send, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useEditorStore } from "@/features/editor/store";

/** Compose and send an FCM push notification to a topic (requires the Firebase connection on the server). */
export function PushDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const notify = useEditorStore((s) => s.notify);
  const [title, setTitle] = useState("Hello from the studio");
  const [body, setBody] = useState("This is a test push notification.");
  const [topic, setTopic] = useState("all");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  if (!open) return null;

  const send = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, body, topic }) });
      const data = (await response.json()) as { ok?: boolean; messageId?: string; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Push failed");
      notify("info", `Push sent to topic "${topic}" (message ${data.messageId}).`);
      onClose();
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Push failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={ref} aria-labelledby="push-title" className="m-auto w-[min(420px,92vw)] rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-0 text-[var(--studio-text)] backdrop:bg-black/60" onClose={onClose}>
      <div className="flex items-center justify-between border-b border-[var(--studio-border)] px-4 py-3">
        <h2 id="push-title" className="text-sm font-semibold">Send push notification</h2>
        <button type="button" className="studio-btn studio-icon-btn" aria-label="Close push dialog" onClick={onClose}><X size={15} aria-hidden /></button>
      </div>
      <div className="grid gap-2 p-4 text-xs">
        <label className="grid gap-0.5 text-[var(--studio-muted)]">
          Title
          <input className="studio-input h-8 text-xs" aria-label="Notification title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="grid gap-0.5 text-[var(--studio-muted)]">
          Body
          <textarea className="studio-input h-16 resize-none text-xs" aria-label="Notification body" value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <label className="grid gap-0.5 text-[var(--studio-muted)]">
          Topic (subscribers via the Push notification flow block)
          <input className="studio-input h-8 font-mono text-xs" aria-label="FCM topic" value={topic} onChange={(e) => setTopic(e.target.value)} />
        </label>
        <p className="text-[10px] leading-relaxed text-[var(--studio-muted)]">
          Requires <code>FIREBASE_SERVICE_ACCOUNT</code> (service account JSON) on the server. Users subscribe to topics with the <b>Push notification</b> flow block.
        </p>
      </div>
      <div className="flex justify-end gap-2 border-t border-[var(--studio-border)] px-4 py-3">
        <button type="button" className="studio-btn studio-btn-border" onClick={onClose}>Cancel</button>
        <button type="button" className="studio-btn studio-btn-primary" disabled={busy || !title.trim() || !body.trim()} onClick={() => void send()}><Send size={13} aria-hidden /> Send</button>
      </div>
    </dialog>
  );
}
