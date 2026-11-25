"use client";

import { X } from "lucide-react";
import { useEffect } from "react";
import { useEditorStore } from "./store";

export function NoticeToast() {
  const notice = useEditorStore((s) => s.notice);
  const dismiss = useEditorStore((s) => s.dismissNotice);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(dismiss, notice.kind === "error" ? 6000 : 3000);
    return () => clearTimeout(t);
  }, [notice, dismiss]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4" aria-live="polite" aria-atomic="true">
      {notice && (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className="pointer-events-auto flex max-w-lg items-start gap-2 rounded-lg border px-3 py-2 text-xs shadow-xl"
          style={{ background: "var(--studio-panel)", borderColor: notice.kind === "error" ? "var(--studio-danger)" : "var(--studio-border)" }}
        >
          <span className="flex-1">{notice.message}</span>
          <button type="button" className="text-[var(--studio-muted)]" aria-label="Dismiss message" onClick={dismiss}>
            <X size={13} aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
