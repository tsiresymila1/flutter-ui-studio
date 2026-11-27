"use client";

import { ExternalLink, LogOut, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { SimpleSelect } from "@/components/ui/select";
import { parseProjectFile } from "@/core/persistence";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { importProjectDocument } from "@/features/projects/project-actions";
import {
  REOPEN_KEY,
  createBranch,
  createRepo,
  getSession,
  listBranches,
  listRepos,
  loadLink,
  openProject,
  openPullRequest,
  pushFiles,
  saveLink,
  signOut,
  type PullRequestInfo,
  type PushOutcome,
  type RepoInfo,
  type SessionInfo,
} from "./api";
import { buildPushFiles } from "./push-files";

const NEW = "__new__";

/**
 * One repository per project. `push`: choose (or create) the repository and branch, then push the generated project as one commit.
 * `open`: choose a repository and branch that hold a studio project and open it as a new project (`onOpened` runs after).
 */
export function GitHubDialog({ open, onClose, mode = "push", onOpened }: { open: boolean; onClose: () => void; mode?: "push" | "open"; onOpened?: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="github-title"
      className="m-auto w-[min(520px,96vw)] rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-0 text-[var(--studio-text)] backdrop:bg-black/60"
      onClose={onClose}
    >
      {open && <Body onClose={onClose} mode={mode} onOpened={onOpened} />}
    </dialog>
  );
}

function Body({ onClose, mode, onOpened }: { onClose: () => void; mode: "push" | "open"; onOpened?: () => void }) {
  const doc = useEditorStore(selectDoc);
  const opening = mode === "open";
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [repos, setRepos] = useState<RepoInfo[]>([]);
  const [fetched, setFetched] = useState<{ repo: string; names: string[]; defaultBranch: string } | null>(null);
  const [repo, setRepo] = useState<string>("");
  const [branch, setBranch] = useState<string>("");
  const branches = fetched && fetched.repo === repo ? fetched : null;
  const [newRepo, setNewRepo] = useState("");
  const [isPrivate, setPrivate] = useState(true);
  const [newBranch, setNewBranch] = useState("");
  const [message, setMessage] = useState("Update from Flutter UI Studio");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<PushOutcome | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [truncated, setTruncated] = useState(false);
  const [wantPr, setWantPr] = useState(false);
  const [prTitle, setPrTitle] = useState<string | null>(null);
  const [prBody, setPrBody] = useState("");
  const [pr, setPr] = useState<PullRequestInfo | null>(null);

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Something went wrong");

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const info = await getSession();
        if (!live) return;
        setSession(info);
        if (!info.user) return;
        const { repos: list, truncated: cut } = await listRepos();
        if (!live) return;
        setRepos(list);
        setTruncated(cut === true);
        const link = opening ? null : loadLink(doc.id);
        if (link && list.some((r) => r.fullName === link.repo)) {
          setRepo(link.repo);
          setBranch(link.branch);
        }
      } catch (e) {
        if (live) fail(e);
      }
    })();
    return () => {
      live = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `opening` is fixed for the dialog's lifetime
  }, [doc.id]);

  useEffect(() => {
    if (!repo || repo === NEW) return;
    let live = true;
    listBranches(repo)
      .then((b) => {
        if (!live) return;
        setFetched({ repo, ...b });
        setBranch((current) => (current === NEW || b.names.includes(current) ? current : b.defaultBranch));
      })
      .catch((e) => live && fail(e));
    return () => {
      live = false;
    };
  }, [repo]);

  const push = useCallback(async () => {
    setBusy(true);
    setError(null);
    setOutcome(null);
    setPr(null);
    setWarning(null);
    try {
      let target = repo;
      let targetBranch = branch;
      let base = branches?.defaultBranch ?? "main";
      if (repo === NEW) {
        const created = await createRepo(newRepo.trim(), isPrivate);
        target = created.fullName;
        targetBranch = created.defaultBranch;
        base = created.defaultBranch;
        setRepos((r) => [created, ...r]);
        setRepo(created.fullName);
        setBranch(created.defaultBranch);
      } else if (branch === NEW) {
        await createBranch(repo, newBranch.trim(), branches?.defaultBranch ?? "main");
        targetBranch = newBranch.trim();
        setFetched((b) => (b ? { ...b, names: [...b.names, targetBranch] } : b));
        setBranch(targetBranch);
      }
      const plan = await buildPushFiles(doc);
      const notes = [plan.errors ? `${plan.errors} export error${plan.errors === 1 ? "" : "s"} (see Diagnostics): the code was pushed anyway.` : "", plan.missingAssets.length ? `Not pushed, the image data is gone from this browser: ${plan.missingAssets.join(", ")}.` : ""].filter(Boolean);
      setWarning(notes.join(" ") || null);
      setOutcome(await pushFiles(target, targetBranch, message.trim(), plan.files));
      saveLink(doc.id, { repo: target, branch: targetBranch });
      if (wantPr && targetBranch !== base) {
        try {
          setPr(await openPullRequest(target, targetBranch, base, (prTitle ?? message).trim(), prBody));
        } catch (e) {
          setError(`Pushed, but the pull request could not be opened: ${e instanceof Error ? e.message : "unknown error"}`);
        }
      }
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }, [repo, branch, newRepo, isPrivate, newBranch, message, branches, doc, wantPr, prTitle, prBody]);

  const openIt = useCallback(async () => {
    setBusy(true);
    setError(null);
    setWarning(null);
    try {
      const data = await openProject(repo, branch);
      const parsed = parseProjectFile(data.document);
      if (!parsed.ok) throw new Error(`The project in this branch is not valid: ${parsed.errors[0]?.path ? `${parsed.errors[0].path}: ` : ""}${parsed.errors[0]?.message ?? "unreadable"}`);
      const opened = await importProjectDocument(parsed.value, Object.fromEntries(data.assets.map((a) => [a.id, a.base64])));
      saveLink(opened.id, { repo, branch });
      useEditorStore.getState().notify("info", `Opened “${opened.name}” from ${repo}${data.missing.length ? `. Missing images: ${data.missing.join(", ")}` : ""}.`);
      onOpened?.();
      onClose();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }, [repo, branch, onOpened, onClose]);

  const ready = opening ? !busy && repo !== "" && repo !== NEW && branch !== "" && branch !== NEW : !busy && message.trim() !== "" && (repo === NEW ? newRepo.trim() !== "" : repo !== "" && (branch === NEW ? newBranch.trim() !== "" : branch !== ""));
  const needle = filter.trim().toLowerCase();
  const shown = needle ? repos.filter((r) => r.fullName.toLowerCase().includes(needle) || r.fullName === repo) : repos;
  const repoOptions = [...(opening ? [] : [{ value: NEW, label: "＋ New repository…" }]), ...shown.map((r) => ({ value: r.fullName, label: `${r.fullName}${r.private ? " · private" : ""}` }))];
  const canPr = !opening && repo !== "" && repo !== NEW && branch !== "" && (branch === NEW || branch !== branches?.defaultBranch);
  const branchOptions = [...(opening ? [] : [{ value: NEW, label: "＋ New branch…" }]), ...(branches?.names ?? []).map((n) => ({ value: n, label: n }))];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 whitespace-normal p-4 text-xs [overflow-wrap:anywhere]">
      <div className="flex items-center justify-between gap-3">
        <h2 id="github-title" className="text-sm font-semibold">
          {opening ? "Open from GitHub" : "Push to GitHub"}
        </h2>
        <button type="button" className="studio-btn studio-icon-btn" aria-label="Close" onClick={onClose}>
          <X size={15} aria-hidden />
        </button>
      </div>

      {!session && !error && <p role="status" className="text-[var(--studio-muted)]">Checking your GitHub connection…</p>}

      {session && !session.configured && (
        <p className="leading-relaxed text-[var(--studio-muted)]">
          GitHub is not set up on this server. Create a GitHub OAuth App, then set <code>GITHUB_CLIENT_ID</code>, <code>GITHUB_CLIENT_SECRET</code> and <code>STUDIO_SESSION_SECRET</code> (see <code>.env.example</code>) and restart.
        </p>
      )}

      {session?.configured && !session.user && (
        <div className="grid gap-2">
          <p className="leading-relaxed text-[var(--studio-muted)]">{opening ? "Sign in with GitHub to open a project you pushed from the studio. It is opened as a new project here; nothing is changed on GitHub." : "Sign in with GitHub to push this project to a repository. Your project stays here; only the generated Flutter files are sent when you press Push."}</p>
          {/* A plain link: the sign-in is a full-page redirect to GitHub and back. */}
          <a className="studio-btn studio-btn-primary justify-self-start" href="/api/auth/github/login" onClick={() => sessionStorage.setItem(REOPEN_KEY, "1")}>
            Sign in with GitHub
          </a>
        </div>
      )}

      {session?.user && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {session.user.avatar && <img src={session.user.avatar} alt="" width={20} height={20} className="rounded-full" />}
              <span className="truncate">Signed in as <b>{session.user.login}</b></span>
            </span>
            <button
              type="button"
              className="studio-btn studio-btn-border"
              onClick={() => void signOut().then(() => { setSession({ ...session, user: null }); setRepos([]); setRepo(""); })}
            >
              <LogOut size={12} aria-hidden /> Sign out
            </button>
          </div>

          <div className="grid gap-1">
            <span className="text-[var(--studio-muted)]">{opening ? "Repository" : "Repository (one per project)"}</span>
            {repos.length > 8 && (
              <input type="search" className="studio-input" aria-label="Filter repositories" placeholder={`Filter ${repos.length} repositories…`} value={filter} onChange={(e) => setFilter(e.target.value)} />
            )}
            {!opening && repo !== NEW && (
              <button type="button" className="studio-btn studio-btn-border justify-self-start" onClick={() => { setRepo(NEW); setBranch(""); setOutcome(null); }}>
                ＋ New repository
              </button>
            )}
            <SimpleSelect label="Repository" value={repo || undefined} options={repoOptions} placeholder="Choose a repository…" onValueChange={(v) => { setRepo(v); setBranch(""); setOutcome(null); }} />
            {truncated && <p className="text-[11px] text-[var(--studio-muted)]">Only the {repos.length} most recently pushed repositories are listed. Filter by name, or create a new one.</p>}
            {repo === NEW && (
              <div className="grid gap-1.5">
                <input className="studio-input font-mono" aria-label="New repository name" placeholder="my-flutter-app" value={newRepo} onChange={(e) => setNewRepo(e.target.value)} />
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} /> Private repository
                </label>
              </div>
            )}
          </div>

          {repo !== "" && repo !== NEW && (
            <div className="grid gap-1">
              <span className="text-[var(--studio-muted)]">Branch</span>
              <SimpleSelect label="Branch" value={branch || undefined} options={branchOptions} placeholder="Choose a branch…" onValueChange={(v) => { setBranch(v); setOutcome(null); }} />
              {branch === NEW && (
                <input className="studio-input font-mono" aria-label="New branch name" placeholder={`from ${branches?.defaultBranch ?? "main"}`} value={newBranch} onChange={(e) => setNewBranch(e.target.value)} />
              )}
            </div>
          )}

          {!opening && (
            <>
          <label className="grid gap-1">
            <span className="text-[var(--studio-muted)]">Commit message</span>
            <input className="studio-input" aria-label="Commit message" value={message} onChange={(e) => setMessage(e.target.value)} />
          </label>
          {canPr && (
            <div className="grid gap-1.5">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={wantPr} onChange={(e) => setWantPr(e.target.checked)} /> Open a pull request into {branches?.defaultBranch ?? "the default branch"}
              </label>
              {wantPr && (
                <>
                  <input className="studio-input" aria-label="Pull request title" value={prTitle ?? message} onChange={(e) => setPrTitle(e.target.value)} />
                  <textarea className="studio-input h-16 py-1" aria-label="Pull request description" placeholder="Description (optional)" value={prBody} onChange={(e) => setPrBody(e.target.value)} />
                </>
              )}
            </div>
          )}
          <p className="text-[11px] leading-snug text-[var(--studio-muted)]">
            One commit replaces <code>lib/</code>, <code>test/</code>, <code>assets/images/</code>, <code>pubspec.yaml</code>, <code>README.md</code> and <code>.studio/</code>. Anything else in the repository (platform folders, workflows) is left alone.
          </p>
            </>
          )}

          <div className="flex items-center gap-2">
            <button type="button" className="studio-btn studio-btn-primary" disabled={!ready} onClick={() => void (opening ? openIt() : push())}>
              {opening ? (busy ? "Opening…" : "Open project") : busy ? "Pushing…" : "Push"}
            </button>
            {!opening && outcome && (
              <p role="status" className="min-w-0">
                {"unchanged" in outcome ? (
                  "Nothing changed since the last push."
                ) : (
                  <>
                    Pushed to <b>{outcome.branch}</b>: {outcome.added} new, {outcome.changed} changed, {outcome.removed} removed ·{" "}
                    <a className="inline-flex items-center gap-1 underline" href={outcome.url} target="_blank" rel="noreferrer">
                      View commit <ExternalLink size={11} aria-hidden />
                    </a>
                    {pr && (
                      <>
                        {" · "}
                        <a className="inline-flex items-center gap-1 underline" href={pr.url} target="_blank" rel="noreferrer">
                          {pr.existing ? "Pull request" : "Opened pull request"} #{pr.number} <ExternalLink size={11} aria-hidden />
                        </a>
                      </>
                    )}
                  </>
                )}
              </p>
            )}
          </div>
        </>
      )}

      {warning && <p className="text-[11px]" style={{ color: "var(--studio-warning, #d97706)" }}>{warning}</p>}
      {error && (
        <p role="alert" style={{ color: "var(--studio-danger)" }}>
          {error}
        </p>
      )}
    </div>
  );
}
