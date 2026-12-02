"use client";

import {
  AlertCircle,
  Bell,
  Check,
  ChevronDown,
  FolderOpen,
  Loader2,
  Maximize,
  Moon,
  GitBranch,
  Sun,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Play,
  Redo2,
  Undo2,
  Download,
  Github,
  ZoomIn,
  ZoomOut,
  Keyboard,
  Sparkles,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { REOPEN_KEY, loadLink, type GitHubLink } from "@/features/github/api";
import { GitHubDialog } from "@/features/github/GitHubDialog";
import { UserMenu } from "@/features/github/UserMenu";
import { renameProject, setScreenSize } from "@/core/commands";
import { exportProjectFile, slugify } from "@/core/persistence";
import { CUSTOM_DEVICE_ID, DEVICE_PRESETS, matchDevice } from "@/features/canvas/devices";
import { PreviewDialog } from "@/features/code/PreviewDialog";
import { Logo } from "@/components/Logo";
import { McpBridgeControl } from "@/features/mcp/McpBridgeControl";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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

/** Top-level GitHub entry: shows the repository this project pushes to, or just "GitHub" until it is linked. */
function GitHubButton() {
  const doc = useEditorStore(selectDoc);
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState(0);
  // Read again when the dialog closes: a push may have linked a repository.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const link: GitHubLink | null = useMemo(() => loadLink(doc.id), [doc.id, closed]);
  const label = link ? `${link.repo} \u00b7 ${link.branch}` : "GitHub";
  return (
    <>
      <button type="button" className="studio-btn studio-btn-border" aria-label={link ? `GitHub: ${label}` : "GitHub"} title={link ? `Linked to ${label}. Click to push.` : "Push this project to GitHub"} onClick={() => setOpen(true)}>
        <Github size={13} aria-hidden />
        <span className={link ? "hidden max-w-36 truncate xl:inline" : "hidden xl:inline"}>{label}</span>
      </button>
      <GitHubDialog open={open} onClose={() => { setOpen(false); setClosed((n) => n + 1); }} />
    </>
  );
}

function ExportMenu() {
  const [open, setOpen] = useState(false);
  // Back from GitHub's sign-in page: reopen the dialog where the user left it.
  const [github, setGithub] = useState(() => sessionStorage.getItem(REOPEN_KEY) !== null);
  useEffect(() => sessionStorage.removeItem(REOPEN_KEY), []);
  const doc = useEditorStore(selectDoc);
  const openBottom = useEditorStore((s) => s.openBottom);
  const notify = useEditorStore((s) => s.notify);

  const item = "flex w-full items-center rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--studio-accent-soft)]";
  return (
    // A popover in a portal: the toolbar scrolls sideways when it is full, and a menu inside it would be clipped and scroll it.
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="studio-btn studio-btn-primary" aria-haspopup="menu" aria-expanded={open}>
          <Download size={13} aria-hidden /> Export <ChevronDown size={12} aria-hidden />
        </button>
      </PopoverTrigger>
      {open && (
        <PopoverContent align="end" role="menu" aria-label="Export" className="w-56 p-1">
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
          <div className="my-1 border-t border-[var(--studio-border)]" role="separator" />
          <button role="menuitem" type="button" className={item} onClick={() => { setOpen(false); setGithub(true); }}>
            Push to GitHub…
          </button>
          <button
            role="menuitem"
            type="button"
            className={item}
            onClick={() => {
              setOpen(false);
              void (async () => {
                notify("info", "APK build started on the server…");
                try {
                  const start = await fetch("/api/build/apk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ doc }) });
                  if (!start.ok) {
                    const { error } = (await start.json()) as { error?: string };
                    notify("error", `Could not start the build: ${error ?? start.statusText}`);
                    return;
                  }
                  const { jobId } = (await start.json()) as { jobId: string };
                  let done = false;
                  let lastLog = "";
                  for (let i = 0; i < 120 && !done; i++) {
                    await new Promise((r) => setTimeout(r, 5000));
                    const poll = await fetch(`/api/build/apk?jobId=${jobId}`);
                    if (!poll.ok) continue;
                    const status = (await poll.json()) as { status: string; log: string };
                    if (status.log !== lastLog) {
                      lastLog = status.log;
                      const tail = status.log.split("\n").filter(Boolean).at(-1) ?? "";
                      notify("info", `Building… ${tail.slice(0, 120)}`);
                    }
                    if (status.status === "error") {
                      notify("error", `APK build failed: ${status.log.slice(-300)}`);
                      done = true;
                      return;
                    }
                    if (status.status === "done") {
                      const apk = await fetch(`/api/build/apk?jobId=${jobId}&download=1`);
                      if (!apk.ok) {
                        notify("error", "The APK could not be downloaded.");
                        done = true;
                        return;
                      }
                      downloadBytes(`${slugify(doc.name)}-release.apk`, new Uint8Array(await apk.arrayBuffer()), "application/vnd.android.package-archive");
                      notify("info", "APK built.");
                      done = true;
                    }
                  }
                  if (!done) notify("error", "APK build timed out after 10 minutes.");
                } catch {
                  notify("error", "The Flutter builder is not reachable (is the builder service running?).");
                }
              })();
            }}
          >
            Build APK (server)
          </button>
        </PopoverContent>
      )}
      <GitHubDialog open={github} onClose={() => setGithub(false)} />
    </Popover>
  );
}

export function Toolbar({
  onOpenProjects,
  onOpenAi,
  onOpenPush,
  onOpenCollab,
  panels,
}: {
  onOpenProjects: () => void;
  onOpenAi: () => void;
  onOpenPush: () => void;
  onOpenCollab: () => void;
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
  const previewConditions = useEditorStore((s) => s.previewConditions);
  const bottomOpen = useEditorStore((s) => s.bottomOpen);
  const { undo, redo, run, setZoom, requestFit, setBottomOpen, openBottom, setShortcutsOpen, setPreviewBrightness, setPreviewConditions } = useEditorStore.getState();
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
        <span className="flex shrink-0 items-center gap-1.5">
          <Logo size={22} />
          <span className="hidden whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider text-[var(--studio-accent)] xl:inline">Flutter UI Studio</span>
        </span>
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
        <IconButton
          label={previewConditions ? "Conditions are applied on the canvas (variables at their initial values). Show every widget instead" : "Show widgets as if their conditions held: apply conditions with initial values"}
          icon={GitBranch}
          pressed={previewConditions}
          onClick={() => setPreviewConditions(!previewConditions)}
        />
      </div>

      <div className="flex shrink-0 items-center gap-1 whitespace-nowrap">
        <IconButton label="Toggle left panel" icon={PanelLeft} pressed={panels.left} onClick={panels.toggleLeft} />
        <IconButton label="Toggle code panel" icon={PanelBottom} pressed={bottomOpen} onClick={() => (bottomOpen ? setBottomOpen(false) : openBottom("code"))} />
        <IconButton label="Toggle inspector" icon={PanelRight} pressed={panels.right} onClick={panels.toggleRight} />
        <IconButton label="Keyboard shortcuts (?)" icon={Keyboard} onClick={() => setShortcutsOpen(true)} />
        <button type="button" className="studio-btn hidden xl:inline-flex" aria-label="Run" aria-pressed={runOpen && !runHidden} title={!runOpen ? "Run the app with your own Flutter SDK" : runHidden ? "Show the running app" : "Hide the running app (it keeps running)"} onClick={() => (runOpen ? setRunHidden((v) => !v) : (setRunOpen(true), setRunHidden(false)))}>
          <Play size={13} aria-hidden /> <span className="hidden 2xl:inline">Run</span>{runOpen && runHidden && <span aria-label="running in the background" className="ml-1 h-1.5 w-1.5 rounded-full bg-[var(--studio-accent)]" />}
        </button>
        <button type="button" className="studio-btn hidden xl:inline-flex" aria-label="AI assistant" title="Generate a screen or explain the project with a local or remote AI" onClick={onOpenAi}>
          <Sparkles size={13} aria-hidden /> <span className="hidden 2xl:inline">AI</span>
        </button>
        <McpBridgeControl />
        <button type="button" className="studio-btn hidden xl:inline-flex" aria-label="Send push notification" title="Send an FCM push to a topic" onClick={onOpenPush}>
          <Bell size={13} aria-hidden /> <span className="hidden 2xl:inline">Push</span>
        </button>
        <button type="button" className="studio-btn hidden xl:inline-flex" aria-label="Collaborate in real time" title="Share this project with other editors" onClick={onOpenCollab}>
          <Users size={13} aria-hidden /> <span className="hidden 2xl:inline">Share</span>
        </button>
        <button type="button" className="studio-btn hidden xl:inline-flex" aria-label="DartPad" title="Run the app with real Flutter in DartPad (online, no install)" onClick={() => setPreviewOpen(true)}>
          <Play size={13} aria-hidden /> <span className="hidden 2xl:inline">DartPad</span>
        </button>
        {runOpen && <RunPanel doc={doc} hidden={runHidden} onClose={() => { setRunOpen(false); setRunHidden(false); }} />}
        <PreviewDialog doc={doc} open={previewOpen} onClose={() => setPreviewOpen(false)} />
        <GitHubButton />
        <ExportMenu />
        <UserMenu />
      </div>
    </header>
  );
}
