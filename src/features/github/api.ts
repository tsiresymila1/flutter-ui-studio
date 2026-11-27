/** Browser side of the GitHub integration: thin typed calls to the studio's own `/api` routes (the token never reaches the page). */
export type SessionInfo = { mode: "off" | "optional" | "required"; configured: boolean; user: { login: string; name: string | null; avatar: string } | null };
export type RepoInfo = { fullName: string; private: boolean; defaultBranch: string };
export type PushFile = { path: string; content: string; encoding: "utf8" | "base64" };
export type PushOutcome = { commitSha: string; url: string; branch: string; added: number; changed: number; removed: number } | { unchanged: true };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, { method: init?.method ?? "GET", headers: init?.body ? { "Content-Type": "application/json" } : undefined, body: init?.body ? JSON.stringify(init.body) : undefined });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`);
  return data;
}

export const getSession = () => request<SessionInfo>("/api/auth/session");
export const signOut = () => request<{ ok: true }>("/api/auth/logout", { method: "POST" });
export const listRepos = () => request<{ repos: RepoInfo[]; truncated?: boolean }>("/api/github/repos");
export const createRepo = (name: string, isPrivate: boolean) => request<{ repo: RepoInfo }>("/api/github/repos", { method: "POST", body: { name, private: isPrivate } }).then((r) => r.repo);
export const listBranches = (repo: string) => request<{ names: string[]; defaultBranch: string }>(`/api/github/branches?repo=${encodeURIComponent(repo)}`);
export const createBranch = (repo: string, name: string, from: string) => request<{ ok: true }>("/api/github/branches", { method: "POST", body: { repo, name, from } });
export type OpenedProject = { document: string; assets: { id: string; mimeType: string; base64: string }[]; missing: string[] };
export const openProject = (repo: string, branch: string) => request<OpenedProject>(`/api/github/project?repo=${encodeURIComponent(repo)}&branch=${encodeURIComponent(branch)}`);
export type PullRequestInfo = { number: number; url: string; existing: boolean };
export const openPullRequest = (repo: string, head: string, base: string, title: string, body: string) =>
  request<PullRequestInfo>("/api/github/pull-request", { method: "POST", body: { repo, head, base, title, ...(body.trim() ? { body } : {}) } });
export const pushFiles = (repo: string, branch: string, message: string, files: PushFile[]) => request<PushOutcome>("/api/github/push", { method: "POST", body: { repo, branch, message, files } });

/** Where a project goes: one repository per project, remembered in this browser. */
export type GitHubLink = { repo: string; branch: string };
const linkKey = (projectId: string) => `studio-github:${projectId}`;
export function loadLink(projectId: string): GitHubLink | null {
  try {
    const raw = JSON.parse(localStorage.getItem(linkKey(projectId)) ?? "null") as Partial<GitHubLink> | null;
    return raw && typeof raw.repo === "string" && typeof raw.branch === "string" ? { repo: raw.repo, branch: raw.branch } : null;
  } catch {
    return null;
  }
}
export const saveLink = (projectId: string, link: GitHubLink): void => localStorage.setItem(linkKey(projectId), JSON.stringify(link));

/** Set before leaving for GitHub so the dialog reopens when the user comes back signed in. */
export const REOPEN_KEY = "studio-github-reopen";
