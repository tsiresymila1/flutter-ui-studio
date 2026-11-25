"use client";

import { ExternalLink, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ProjectDocument } from "@/core/document";
import { getAssetStore } from "@/features/projects/asset-service";
import { blobToBase64 } from "@/shared/base64";
import { buildPreviewSource } from "./preview-source";

const DARTPAD_ORIGIN = "https://dartpad.dev";

/** Runs the exported app in DartPad (real Flutter on the web). DartPad takes one file, so the project is merged into one. */
export function PreviewDialog({ doc, open, onClose }: { doc: ProjectDocument; open: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [assetData, setAssetData] = useState<Record<string, string>>({});

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  /* Read the stored images once per opening (the source embeds them). */
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      const next: Record<string, string> = {};
      for (const asset of doc.assets) {
        const blob = await getAssetStore().get(doc.id, asset.id).catch(() => null);
        if (blob) next[asset.id] = await blobToBase64(blob);
      }
      if (!cancelled) setAssetData(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, doc.id, doc.assets]);

  const { source, skippedAssets } = useMemo(() => (open ? buildPreviewSource(doc, assetData) : { source: "", skippedAssets: [] }), [open, doc, assetData]);

  /* DartPad announces `ready`, then accepts the source through postMessage; re-send when the document changes. */
  useEffect(() => {
    if (!open) return;
    const send = () => frameRef.current?.contentWindow?.postMessage({ type: "sourceCode", sourceCode: source }, DARTPAD_ORIGIN);
    const onMessage = (e: MessageEvent) => {
      if (e.origin === DARTPAD_ORIGIN && (e.data as { type?: string } | null)?.type === "ready") send();
    };
    window.addEventListener("message", onMessage);
    send();
    return () => window.removeEventListener("message", onMessage);
  }, [open, source]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="preview-title"
      className="m-auto h-[min(760px,92vh)] w-[min(1080px,96vw)] rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-0 text-[var(--studio-text)] backdrop:bg-black/60"
      onClose={onClose}
    >
      {open && (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--studio-border)] px-4 py-2.5">
            <div>
              <h2 id="preview-title" className="text-sm font-semibold">
                Flutter preview
              </h2>
              <p className="text-[11px] text-[var(--studio-muted)]">
                Runs your app with real Flutter in DartPad (needs internet). Press <b>Run</b> there after changes.
                {skippedAssets.length > 0 && ` Images not embedded (over 256 KB or missing): ${skippedAssets.join(", ")}.`}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="studio-btn studio-btn-border"
                onClick={() => void navigator.clipboard.writeText(source)}
                title="Copy the merged Dart source (paste it into dartpad.dev yourself)"
              >
                Copy source
              </button>
              <a className="studio-btn studio-btn-border" href={DARTPAD_ORIGIN} target="_blank" rel="noreferrer">
                <ExternalLink size={13} aria-hidden /> DartPad
              </a>
              <button type="button" className="studio-btn studio-icon-btn" aria-label="Close preview" onClick={onClose}>
                <X size={15} aria-hidden />
              </button>
            </div>
          </div>
          <iframe ref={frameRef} title="DartPad preview" src={`${DARTPAD_ORIGIN}/?embed=true&theme=dark&run=true`} className="min-h-0 flex-1 border-0" allow="clipboard-write" />
        </div>
      )}
    </dialog>
  );
}
