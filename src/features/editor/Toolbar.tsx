"use client";

import {
  AlertCircle,
  Check,
  ChevronDown,
  FolderOpen,
  Loader2,
  Maximize,
  Moon,
  Sun,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Play,
  Redo2,
  Undo2,
  Download,
  ZoomIn,
  ZoomOut,
  Keyboard,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { renameProject, setScreenSize } from "@/core/commands";
import { exportProjectFile, slugify } from "@/core/persistence";
import { CUSTOM_DEVICE_ID, DEVICE_PRESETS, matchDevice } from "@/features/canvas/devices";
import { PreviewDialog } from "@/features/code/PreviewDialog";
import { RunPanel } from "@/features/code/RunPanel";
import { buildFlutterZip, collectAssetFiles } from "@/features/code/flutter-zip";
import { buildDartExport } from "@/features/code/useDartExport";
import { saveNow } from "@/features/projects/autosave";
import { downloadBytes, downloadTextFile, basename } from "@/shared/download";
import { IconButton } from "@/shared/ui";
import { SimpleSelect } from "@/components/ui/select";
import {
  selectActiveScreen,
  selectCanRedo,
  selectCanUndo,
  selectDoc,
  selectRedoLabel,
  selectUndoLabel,
  useEditorStore,
} from "./store";

function SaveIndicator() {
  const status = useEditorStore((s) => s.saveStatus);
  const error = useEditorStore((s) => s.saveError);
  const info = {
    idle: { icon: Check, text: "Ready", color: "var(--studio-muted)" },
    saved: { icon: Check, text: "Saved locally", color: "var(--studio-ok)" },
    dirty: { icon: Loader2, text: "Unsaved changes", color: "var(--studio-warn)" },
    saving: { icon: Loader2, text: "Saving…", color: "var(--studio-muted)" },
    error: { icon: AlertCircle, text: "Save failed", color: "var(--studio-danger)" },
  }[status];
  const Icon = info.icon;
  return (
    <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px]" role="status" aria-live="polite" style={{ color: info.color }} title={error ?? undefined}>
      <Icon size={13} aria-hidden className={status === "saving" ? "animate-spin" : undefined} />
      <span>{info.text}</span>
      {status === "error" && (
        <button type="button" className="studio-btn h-6 px-1.5 underline" onClick={() => {
            useEditorStore.getState().setSaveStatus("dirty");
            void saveNow();
          }}>
          Retry
        </button>
      )}
    </div>
  );
}

function ExportMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const doc = useEditorStore(selectDoc);
  const openBottom = useEditorStore((s) => s.openBottom);
  const notify = useEditorStore((s) => s.notify);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item = "flex w-full items-center rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--studio-accent-soft)]";
  return (
    <div ref={ref} className="relative">
      <button type="button" className="studio-btn studio-btn-primary" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Download size={13} aria-hidden /> Export <ChevronDown size={12} aria-hidden />
      </button>
      {open && (
        <div role="menu" aria-label="Export" className="absolute right-0 top-full z-30 mt-1 w-56 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel)] p-1 shadow-xl">
          <button
            role="menuitem"
            type="button"
            className={item}
            onClick={() => {
              setOpen(false);
              void buildFlutterZip(doc).then(({ bytes, export: result, missingAssets }) => {
                downloadBytes(`${slugify(doc.name)}-flutter.zip`, bytes as Uint8Array<ArrayBuffer>, "application/zip");
                const errors = result.allDiagnostics.filter((d) => d.severity === "error").length;
                if (missingAssets.length) notify("error", `Exported without ${missingAssets.join(", ")}: the image data is no longer in this browser.`);
                else if (errors) notify("error", `Exported with ${errors} error${errors === 1 ? "" : "s"}. Open Diagnostics to review.`);
              });
            }}
          >
            Flutter files + images (.zip)
          </button>
          <button
            role="menuitem"
            type="button"
            className={item}
            onClick={() => {
              setOpen(false);
              const { files, allDiagnostics } = buildDartExport(doc);
              files.forEach((f, i) => setTimeout(() => downloadTextFile(basename(f.path), f.content), i * 150));
              const errors = allDiagnostics.filter((d) => d.severity === "error").length;
              if (errors) notify("error", `Exported with ${errors} error${errors === 1 ? "" : "s"}. Open Diagnostics to review.`);
            }}
          >
            Dart files (.dart)
          </button>
          <button role="menuitem" type="button" className={item} onClick={() => { setOpen(false); openBottom("code"); }}>
            View generated code
          </button>
          <button
            role="menuitem"
            type="button"
            className={item}
            onClick={() => {
              setOpen(false);
              void collectAssetFiles(doc).then((assetFiles) => {
                const { filename, content } = exportProjectFile(doc, assetFiles);
                downloadTextFile(filename, content, "application/json");
              });
            }}
          >
            Project JSON (.flutter-ui-studio.json)
          </button>
        </div>
      )}
    </div>
  );
}

export function Toolbar({
  onOpenProjects,
  panels,
}: {
  onOpenProjects: () => void;
  panels: { left: boolean; right: boolean; toggleLeft: () => void; toggleRight: () => void };
}) {
  const doc = useEditorStore(selectDoc);
  const screen = useEditorStore(selectActiveScreen);
  const canUndo = useEditorStore(selectCanUndo);
  const canRedo = useEditorStore(selectCanRedo);
  const undoLabel = useEditorStore(selectUndoLabel);
  const redoLabel = useEditorStore(selectRedoLabel);
  const zoom = useEditorStore((s) => s.zoom);
  const previewBrightness = useEditorStore((s) => s.previewBrightness);
  const bottomOpen = useEditorStore((s) => s.bottomOpen);
  const { undo, redo, run, setZoom, requestFit, setBottomOpen, openBottom, setShortcutsOpen, setPreviewBrightness } = useEditorStore.getState();
  const shownBrightness = doc.theme.app ? (previewBrightness ?? (doc.theme.app.themeMode === "dark" ? "dark" : "light")) : "light";

  const deviceId = matchDevice(screen.width, screen.height);
  const [nameEdit, setNameEdit] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [runOpen, setRunOpen] = useState(false);
  const [runHidden, setRunHidden] = useState(false);
  const nameDraft = nameEdit ?? doc.name;

  return (
    <header className="flex h-11 shrink-0 items-center gap-2 overflow-x-auto overflow-y-hidden border-b border-[var(--studio-border)] bg-[var(--studio-panel)] px-2">
      <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
        <span className="hidden shrink-0 whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider text-[var(--studio-accent)] xl:inline">Flutter UI Studio</span>
        <input
          aria-label="Project name"
          // `.studio-input` sets width:100% outside Tailwind's cascade layer, so the width needs `!` to win.
          className="studio-input h-7 w-40! max-w-40! shrink-0 truncate border-transparent bg-transparent font-medium hover:border-[var(--studio-border)]"
          value={nameDraft}
          onChange={(e) => setNameEdit(e.target.value)}
          onBlur={() => {
            const draft = nameDraft;
            setNameEdit(null);
            if (draft.trim() === "" || draft === doc.name) return;
            run((d) => renameProject(d, draft));
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
        <button type="button" className="studio-btn" onClick={onOpenProjects} aria-label="Open projects">
          <FolderOpen size={14} aria-hidden /> <span className="hidden lg:inline">Projects</span>
        </button>
        <SaveIndicator />
      </div>

      <div className="mx-auto flex shrink-0 items-center gap-1 whitespace-nowrap">
        <IconButton label={undoLabel ? `Undo ${undoLabel} (Ctrl/⌘+Z)` : "Undo (Ctrl/⌘+Z)"} icon={Undo2} disabled={!canUndo} onClick={undo} />
        <IconButton label={redoLabel ? `Redo ${redoLabel} (Ctrl/⌘+Shift+Z)` : "Redo (Ctrl/⌘+Shift+Z)"} icon={Redo2} disabled={!canRedo} onClick={redo} />
        <span className="mx-1 h-5 w-px bg-[var(--studio-border)]" aria-hidden />
        <SimpleSelect
          label="Device preset"
          className="h-7 w-auto min-w-[170px]"
          value={deviceId}
          options={[
            ...DEVICE_PRESETS.map((d) => ({ value: d.id, label: `${d.name} (${d.width}×${d.height})` })),
            ...(deviceId === CUSTOM_DEVICE_ID ? [{ value: CUSTOM_DEVICE_ID, label: `Custom (${screen.width}×${screen.height})` }] : []),
          ]}
          onValueChange={(next) => {
            const d = DEVICE_PRESETS.find((p) => p.id === next);
            if (!d) return;
            run((doc2) => setScreenSize(doc2, screen.id, d.width, d.height));
            requestFit();
          }}
        />
        <span className="mx-1 h-5 w-px bg-[var(--studio-border)]" aria-hidden />
        <IconButton label="Zoom out (Ctrl/⌘+−)" icon={ZoomOut} onClick={() => setZoom(zoom / 1.25)} />
        <button type="button" className="studio-btn w-12 tabular-nums" aria-label={`Zoom ${Math.round(zoom * 100)}%. Reset to 100%`} title="Reset to 100% (Ctrl/⌘+0)" onClick={() => setZoom(1)}>
          {Math.round(zoom * 100)}%
        </button>
        <IconButton label="Zoom in (Ctrl/⌘+=)" icon={ZoomIn} onClick={() => setZoom(zoom * 1.25)} />
        <IconButton label="Fit screen to viewport (Ctrl/⌘+1)" icon={Maximize} onClick={requestFit} />
        <IconButton
          label={doc.theme.app ? `Preview ${shownBrightness === "dark" ? "light" : "dark"} theme` : "Add an app theme (Theme tab) to preview dark mode"}
          icon={shownBrightness === "dark" ? Moon : Sun}
          disabled={!doc.theme.app}
          pressed={shownBrightness === "dark"}
          onClick={() => setPreviewBrightness(shownBrightness === "dark" ? "light" : "dark")}
        />
      </div>

      <div className="flex shrink-0 items-center gap-1 whitespace-nowrap">
        <IconButton label="Toggle left panel" icon={PanelLeft} pressed={panels.left} onClick={panels.toggleLeft} />
        <IconButton label="Toggle code panel" icon={PanelBottom} pressed={bottomOpen} onClick={() => (bottomOpen ? setBottomOpen(false) : openBottom("code"))} />
        <IconButton label="Toggle inspector" icon={PanelRight} pressed={panels.right} onClick={panels.toggleRight} />
        <IconButton label="Keyboard shortcuts (?)" icon={Keyboard} onClick={() => setShortcutsOpen(true)} />
        <button type="button" className="studio-btn hidden xl:inline-flex" aria-pressed={runOpen && !runHidden} title={!runOpen ? "Run the app with your own Flutter SDK" : runHidden ? "Show the running app" : "Hide the running app (it keeps running)"} onClick={() => (runOpen ? setRunHidden((v) => !v) : (setRunOpen(true), setRunHidden(false)))}>
          <Play size={13} aria-hidden /> Run{runOpen && runHidden && <span aria-label="running in the background" className="ml-1 h-1.5 w-1.5 rounded-full bg-[var(--studio-accent)]" />}
        </button>
        <button type="button" className="studio-btn hidden xl:inline-flex" title="Run the app with real Flutter in DartPad (online, no install)" onClick={() => setPreviewOpen(true)}>
          <Play size={13} aria-hidden /> DartPad
        </button>
        {runOpen && <RunPanel doc={doc} hidden={runHidden} onClose={() => { setRunOpen(false); setRunHidden(false); }} />}
        <PreviewDialog doc={doc} open={previewOpen} onClose={() => setPreviewOpen(false)} />
        <ExportMenu />
      </div>
    </header>
  );
}
