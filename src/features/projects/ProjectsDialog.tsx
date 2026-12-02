"use client";

import { FileUp, FolderOpen, Github, Plus, Trash2, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { STARTER_KINDS, STARTER_LABELS, type StarterKind, type ValidationIssue } from "@/core/document";
import { MarketplaceSection } from "./MarketplaceSection";
import { parseProjectFile, type ProjectMeta } from "@/core/persistence";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { GitHubDialog } from "@/features/github/GitHubDialog";
import { createNewProject, deleteProjectById, importProjectDocument, listProjects, openProjectById } from "./project-actions";

type Pending = { name: string; doc: ReturnType<typeof parseProjectFile> & { ok: true } } | null;

export function ProjectsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const currentId = useEditorStore(selectDoc).id;
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<ValidationIssue[] | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [starter, setStarter] = useState<StarterKind>("blank");
  const [projectName, setProjectName] = useState("Untitled project");
  const [appId, setAppId] = useState("com.example.myapp");
  const [minSdk, setMinSdk] = useState(21);
  const [targetSdk, setTargetSdk] = useState(34);
  const [platforms, setPlatforms] = useState<("android" | "ios" | "web")[]>(["android", "ios"]);
  const [github, setGithub] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setProjects(await listProjects());
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not read projects");
    }
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      setMessage(null);
      setImportErrors(null);
      setPending(null);
      void refresh();
    }
    if (!open && dialog.open) dialog.close();
  }, [open, refresh]);

  const guard = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (file: File | undefined) => {
    setImportErrors(null);
    setPending(null);
    if (!file) return;
    const parsed = parseProjectFile(await file.text());
    if (!parsed.ok) return setImportErrors(parsed.errors);
    setPending({ name: parsed.value.name, doc: parsed });
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="projects-title"
      className="m-auto max-h-[94vh] w-[min(760px,94vw)] overflow-y-auto rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-0 text-[var(--studio-text)] backdrop:bg-black/60"
      onClose={onClose}
    >
      <div className="flex items-center justify-between border-b border-[var(--studio-border)] px-4 py-3">
        <h2 id="projects-title" className="text-sm font-semibold">
          Projects
        </h2>
        <button type="button" className="studio-btn studio-icon-btn" aria-label="Close projects" onClick={onClose}>
          <X size={15} aria-hidden />
        </button>
      </div>

      <div className="max-h-[60vh] overflow-y-auto px-4 py-3">
        {message && (
          <p role="alert" className="mb-3 flex items-start gap-2 rounded-md bg-[var(--studio-danger)]/15 px-3 py-2 text-xs text-[var(--studio-danger)]">
            <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden /> {message}
          </p>
        )}
        <ul className="grid gap-1.5" aria-label="Saved projects">
          {projects.map((p) => (
            <li key={p.id} className="flex items-center gap-2 rounded-md border border-[var(--studio-border)] px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium">
                  {p.name} {p.id === currentId && <span className="ml-1 text-[11px] text-[var(--studio-accent)]">current</span>}
                </p>
                <p className="text-[11px] text-[var(--studio-muted)]">Updated {new Date(p.updatedAt).toLocaleString()}</p>
              </div>
              {p.id !== currentId && (
                <button
                  type="button"
                  className="studio-btn studio-btn-border"
                  disabled={busy}
                  onClick={() =>
                    void guard(async () => {
                      const res = await openProjectById(p.id);
                      if (!res.ok) throw new Error(res.error);
                      onClose();
                    })
                  }
                >
                  <FolderOpen size={14} aria-hidden /> Open
                </button>
              )}
              {confirmDelete === p.id ? (
                <button
                  type="button"
                  className="studio-btn"
                  style={{ background: "var(--studio-danger)", color: "#1a0507" }}
                  disabled={busy}
                  onClick={() =>
                    void guard(async () => {
                      await deleteProjectById(p.id);
                      setConfirmDelete(null);
                      await refresh();
                    })
                  }
                >
                  Confirm delete
                </button>
              ) : (
                <button type="button" className="studio-btn studio-icon-btn" aria-label={`Delete project ${p.name}`} title="Delete project" onClick={() => setConfirmDelete(p.id)}>
                  <Trash2 size={14} aria-hidden />
                </button>
              )}
            </li>
          ))}
          {projects.length === 0 && <li className="py-6 text-center text-xs text-[var(--studio-muted)]">No saved projects yet.</li>}
        </ul>

        {pending && (
          <div className="mt-3 rounded-md border border-[var(--studio-accent)] bg-[var(--studio-accent-soft)] p-3 text-xs">
            <p>
              Import “<b>{pending.name}</b>” as a <b>new</b> project? Your current project is not changed.
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                className="studio-btn studio-btn-primary"
                disabled={busy}
                onClick={() =>
                  void guard(async () => {
                    await importProjectDocument(pending.doc.value, pending.doc.assetFiles);
                    onClose();
                  })
                }
              >
                Import and open
              </button>
              <button type="button" className="studio-btn" onClick={() => setPending(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {importErrors && (
          <div role="alert" className="mt-3 rounded-md border border-[var(--studio-danger)] p-3 text-xs">
            <p className="font-medium text-[var(--studio-danger)]">This file cannot be imported. Nothing was changed.</p>
            <ul className="mt-1.5 max-h-32 list-disc overflow-y-auto pl-4 text-[var(--studio-muted)]">
              {importErrors.slice(0, 8).map((e, i) => (
                <li key={i}>
                  {e.path && <code className="text-[var(--studio-text)]">{e.path}</code>} {e.message}
                </li>
              ))}
              {importErrors.length > 8 && <li>…and {importErrors.length - 8} more</li>}
            </ul>
          </div>
        )}
      </div>

      <div className="border-t border-[var(--studio-border)] px-4 py-3">
        <div className="mb-2">
          <h3 className="text-xs font-semibold">New project</h3>
        </div>
        <div className="mb-3 grid grid-cols-2 gap-2">
          <label className="grid gap-0.5 text-[10px] text-[var(--studio-muted)]">
            Project name
            <input className="studio-input h-7 text-xs" aria-label="Project name" value={projectName} onChange={(e) => setProjectName(e.target.value)} />
          </label>
          <label className="grid gap-0.5 text-[10px] text-[var(--studio-muted)]">
            App id (namespace)
            <input className="studio-input h-7 font-mono text-xs" aria-label="App id" placeholder="com.example.myapp" value={appId} onChange={(e) => setAppId(e.target.value)} />
          </label>
          <label className="grid gap-0.5 text-[10px] text-[var(--studio-muted)]">
            Android min SDK
            <input type="number" min={16} max={35} className="studio-input h-7 text-xs" aria-label="Android min SDK" value={minSdk} onChange={(e) => setMinSdk(Number(e.target.value))} />
          </label>
          <label className="grid gap-0.5 text-[10px] text-[var(--studio-muted)]">
            Android target SDK
            <input type="number" min={16} max={35} className="studio-input h-7 text-xs" aria-label="Android target SDK" value={targetSdk} onChange={(e) => setTargetSdk(Number(e.target.value))} />
          </label>
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <span className="text-[10px] text-[var(--studio-muted)]">Platforms:</span>
          {(["android", "ios", "web"] as const).map((p) => (
            <label key={p} className="flex items-center gap-1 text-[11px]">
              <input type="checkbox" aria-label={`Build for ${p}`} checked={platforms.includes(p)} onChange={(e) => { setPlatforms((prev) => (e.target.checked ? [...prev, p] : prev.filter((x) => x !== p))); }} />
              {p === "android" ? "Android" : p === "ios" ? "iOS" : "Web"}
            </label>
          ))}
        </div>
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="text-xs font-semibold">Start from a template</h3>
          <span className="text-[10px] text-[var(--studio-muted)]">{STARTER_LABELS[starter]}</span>
        </div>
        <div className="grid grid-cols-5 gap-2" role="group" aria-label="Project templates">
          {STARTER_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              aria-label={`Use ${STARTER_LABELS[kind]} template`}
              aria-pressed={starter === kind}
              onClick={() => setStarter(kind)}
              className={`grid gap-1 rounded-lg border p-1 text-left transition-colors ${starter === kind ? "border-[var(--studio-accent)] bg-[var(--studio-accent-soft)]" : "border-[var(--studio-border)] hover:border-[var(--studio-muted)]"}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- local static SVG thumbnails */}
              <img src={`/templates/${kind}.png`} alt={`${STARTER_LABELS[kind]} preview`} className="h-36 w-full rounded-md bg-[#0e0f12] object-contain" />
              <span className="truncate px-0.5 text-[10px] text-[var(--studio-text)]" title={STARTER_LABELS[kind]}>{STARTER_LABELS[kind]}</span>
            </button>
          ))}
        </div>
        <div className="mt-3">
          <MarketplaceSection onSelect={(t) => { setStarter(t.starter); setProjectName(t.name); }} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--studio-border)] px-4 py-3">
        <button
          type="button"
          className="studio-btn studio-btn-primary"
          disabled={busy}
          onClick={() =>
            void guard(async () => {
              await createNewProject(projectName.trim() || "Untitled project", { starter, appId: appId.trim() || undefined, minSdk, targetSdk, platforms });
              onClose();
            })
          }
        >
          <Plus size={14} aria-hidden /> New project
        </button>
        <button type="button" className="studio-btn studio-btn-border" disabled={busy} onClick={() => fileRef.current?.click()}>
          <FileUp size={14} aria-hidden /> Import JSON…
        </button>
        <button type="button" className="studio-btn studio-btn-border" disabled={busy} onClick={() => setGithub(true)}>
          <Github size={14} aria-hidden /> Open from GitHub…
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          aria-label="Import project JSON file"
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      <GitHubDialog open={github} mode="open" onClose={() => setGithub(false)} onOpened={onClose} />
    </dialog>
  );
}
