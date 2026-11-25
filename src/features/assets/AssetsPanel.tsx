"use client";

import { ImageIcon, ImagePlus, Plus, Trash2 } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { countAssetUsages, renameAsset } from "@/core/commands";
import type { AssetDefinition } from "@/core/document";
import { useAssetUrls } from "@/features/canvas/useAssetUrls";
import { addImage, runInline } from "@/features/editor/actions";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { importImageFile, removeAsset } from "@/features/projects/asset-service";
import { useSubjectDrag } from "@/features/widget-library/drag-source";
import { EmptyState, PanelHeader } from "@/shared/ui";

const kb = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export function AssetsPanel() {
  const doc = useEditorStore(selectDoc);
  const notify = useEditorStore((s) => s.notify);
  const urls = useAssetUrls(doc.id, doc.assets);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  /* Drag a row onto the canvas or Layers to add an Image showing that asset. */
  const drag = useSubjectDrag("asset-image", (target) => {
    if (!(target instanceof Element) || target.closest("input, button")) return null;
    const assetId = target.closest("[data-asset-id]")?.getAttribute("data-asset-id");
    return assetId ? { kind: "widget", type: "Image", props: { asset: assetId } } : null;
  });

  const importFiles = async (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      const error = await importImageFile(file);
      if (error) notify("error", error);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void importFiles(e.dataTransfer.files);
  };

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Assets">
        <button type="button" className="studio-btn studio-btn-border" onClick={() => input.current?.click()}>
          <ImagePlus size={13} aria-hidden /> Import
        </button>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          className="sr-only"
          aria-label="Import images"
          onChange={(e) => {
            if (e.target.files) void importFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </PanelHeader>
      <div
        className="min-h-0 flex-1 overflow-y-auto p-2"
        style={over ? { outline: "2px dashed var(--studio-accent)", outlineOffset: -6 } : undefined}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        {doc.assets.length === 0 ? (
          <EmptyState icon={ImageIcon} title="No images yet">
            Import PNG, JPEG, WebP or GIF files (or drop them here), then use them in an Image widget.
          </EmptyState>
        ) : (
          <ul {...drag} aria-label="Images" className="grid gap-1.5" style={{ touchAction: "none" }}>
            {doc.assets.map((asset) => (
              <AssetRow key={asset.id} asset={asset} url={urls[asset.id]} uses={countAssetUsages(doc, asset.id)} />
            ))}
          </ul>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-[var(--studio-muted)]">
          Images stay in this browser. Export writes them to <code>assets/images/</code> next to the Dart files.
        </p>
      </div>
    </div>
  );
}

function AssetRow({ asset, url, uses }: { asset: AssetDefinition; url: string | undefined; uses: number }) {
  return (
    <li data-asset-id={asset.id} className="group flex items-center gap-2 rounded-md border border-[var(--studio-border)] bg-[var(--studio-panel-2)] p-1.5">
      <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded bg-[var(--studio-bg)]">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- local blob preview
          <img src={url} alt="" draggable={false} className="h-full w-full object-cover" />
        ) : (
          <ImageIcon size={16} className="text-[var(--studio-muted)]" aria-hidden />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <input
          className="studio-input h-6 border-transparent bg-transparent px-1 font-medium hover:border-[var(--studio-border)]"
          aria-label={`Rename image ${asset.name}`}
          defaultValue={asset.name}
          onBlur={(e) => {
            if (e.target.value !== asset.name) {
              const error = runInline((d) => renameAsset(d, asset.id, e.target.value));
              if (error) {
                useEditorStore.getState().notify("error", error);
                e.target.value = asset.name;
              }
            }
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
        <p className="truncate px-1 text-[11px] text-[var(--studio-muted)]">
          {asset.width && asset.height ? `${asset.width}×${asset.height} · ` : ""}
          {kb(asset.byteSize)} · {uses} use{uses === 1 ? "" : "s"}
        </p>
      </div>
      <span className="flex shrink-0 items-center opacity-70 group-hover:opacity-100 focus-within:opacity-100">
        <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={`Add ${asset.name} to the screen`} title="Add an Image with this asset" onClick={() => addImage(asset.id)}>
          <Plus size={13} aria-hidden />
        </button>
        <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={`Delete ${asset.name}`} title="Delete" onClick={() => void removeAsset(asset.id)}>
          <Trash2 size={13} aria-hidden />
        </button>
      </span>
    </li>
  );
}
