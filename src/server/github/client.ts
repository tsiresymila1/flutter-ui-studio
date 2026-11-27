import { createHash } from "node:crypto";

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export type Repo = { fullName: string; private: boolean; defaultBranch: string };
export type PushFile = { path: string; content: string; encoding: "utf8" | "base64" };
export type PushResult = { commitSha: string; url: string; branch: string; added: number; changed: number; removed: number } | { unchanged: true };

const API = "https://api.github.com";
/** What a studio push owns in the repository: files it writes are replaced, stale ones under these are removed, nothing else is touched. */
export const MANAGED_PREFIXES = ["lib/", "test/", "assets/images/", ".studio/"] as const;
export const MANAGED_FILES = ["pubspec.yaml", "README.md", "flutter_ui_studio_manifest.json"] as const;
export const isManaged = (path: string): boolean => MANAGED_FILES.includes(path as (typeof MANAGED_FILES)[number]) || MANAGED_PREFIXES.some((p) => path.startsWith(p));

/** Git's own id of a file, so unchanged files are not uploaded again. */
export function gitBlobSha(bytes: Buffer): string {
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

const bytesOf = (f: PushFile): Buffer => Buffer.from(f.content, f.encoding === "base64" ? "base64" : "utf8");

/** The few GitHub REST calls the studio needs. `fetchImpl` is injectable for tests. */
export class GitHubClient {
  constructor(
    private readonly token: string,
    private readonly fetchImpl: Fetch = fetch,
  ) {}

  private async call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const res = await this.fetchImpl(`${API}${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${this.token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "flutter-ui-studio", ...(init.body ? { "Content-Type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    if (!res.ok) {
      let message = res.statusText;
      try {
        message = ((await res.json()) as { message?: string }).message ?? message;
      } catch {}
      throw new GitHubError(res.status, message);
    }
    return (res.status === 204 ? null : await res.json()) as T;
  }

  /** The raw bytes of one file at `ref`, or `null` when it does not exist. Larger than `maxBytes` is an error. */
  async readFile(repo: string, ref: string, path: string, maxBytes: number): Promise<Buffer | null> {
    const res = await this.fetchImpl(`${API}/repos/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`, {
      headers: { Authorization: `Bearer ${this.token}`, Accept: "application/vnd.github.raw+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "flutter-ui-studio" },
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      const message = await res.json().then((d: { message?: string }) => d.message, () => undefined);
      throw new GitHubError(res.status, message ?? res.statusText);
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > maxBytes) throw new GitHubError(413, `${path} is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`);
    return bytes;
  }

  user = () => this.call<{ login: string; name: string | null; avatar_url: string }>("/user");

  async repos(): Promise<Repo[]> {
    const out: Repo[] = [];
    for (let page = 1; page <= 3; page += 1) {
      const batch = await this.call<{ full_name: string; private: boolean; default_branch: string; permissions?: { push?: boolean } }[]>(`/user/repos?per_page=100&sort=pushed&page=${page}`);
      out.push(...batch.filter((r) => r.permissions?.push !== false).map((r) => ({ fullName: r.full_name, private: r.private, defaultBranch: r.default_branch })));
      if (batch.length < 100) break;
    }
    return out;
  }

  /** `auto_init` gives the repository a first commit: the Git Data API cannot write to an empty one. */
  async createRepo(name: string, isPrivate: boolean): Promise<Repo> {
    const r = await this.call<{ full_name: string; private: boolean; default_branch: string }>("/user/repos", { method: "POST", body: { name, private: isPrivate, auto_init: true } });
    return { fullName: r.full_name, private: r.private, defaultBranch: r.default_branch };
  }

  async branches(repo: string): Promise<{ names: string[]; defaultBranch: string }> {
    const [info, list] = await Promise.all([this.call<{ default_branch: string }>(`/repos/${repo}`), this.call<{ name: string }[]>(`/repos/${repo}/branches?per_page=100`)]);
    return { names: list.map((b) => b.name), defaultBranch: info.default_branch };
  }

  async createBranch(repo: string, name: string, from: string): Promise<void> {
    const base = await this.call<{ object: { sha: string } }>(`/repos/${repo}/git/ref/heads/${encodeRef(from)}`);
    await this.call(`/repos/${repo}/git/refs`, { method: "POST", body: { ref: `refs/heads/${name}`, sha: base.object.sha } });
  }

  /** One commit on `branch` that makes the managed part of the repository equal to `files` (blobs → tree → commit → ref). */
  async push(repo: string, branch: string, files: readonly PushFile[], message: string): Promise<PushResult> {
    const ref = await this.call<{ object: { sha: string } }>(`/repos/${repo}/git/ref/heads/${encodeRef(branch)}`);
    const parentSha = ref.object.sha;
    const parent = await this.call<{ tree: { sha: string } }>(`/repos/${repo}/git/commits/${parentSha}`);
    const existing = await this.call<{ tree: { path: string; type: string; sha: string }[]; truncated: boolean }>(`/repos/${repo}/git/trees/${parent.tree.sha}?recursive=1`);
    const have = new Map(existing.tree.filter((e) => e.type === "blob").map((e) => [e.path, e.sha]));

    type Entry = { path: string; mode: "100644"; type: "blob"; sha: string | null };
    const entries: Entry[] = [];
    let added = 0;
    let changed = 0;
    const pending: PushFile[] = [];
    for (const f of files) {
      const current = have.get(f.path);
      if (current !== undefined && current === gitBlobSha(bytesOf(f))) continue;
      pending.push(f);
      if (current === undefined) added += 1;
      else changed += 1;
    }
    for (let i = 0; i < pending.length; i += 6) {
      const batch = await Promise.all(
        pending.slice(i, i + 6).map(async (f) => {
          const blob = await this.call<{ sha: string }>(`/repos/${repo}/git/blobs`, { method: "POST", body: { content: f.content, encoding: f.encoding === "base64" ? "base64" : "utf-8" } });
          return { path: f.path, mode: "100644" as const, type: "blob" as const, sha: blob.sha };
        }),
      );
      entries.push(...batch);
    }
    // A truncated listing means some paths are unknown: removing nothing is safer than removing the wrong files.
    const keep = new Set(files.map((f) => f.path));
    let removed = 0;
    if (!existing.truncated) {
      for (const path of have.keys()) {
        if (isManaged(path) && !keep.has(path)) {
          entries.push({ path, mode: "100644", type: "blob", sha: null });
          removed += 1;
        }
      }
    }
    if (entries.length === 0) return { unchanged: true };

    const tree = await this.call<{ sha: string }>(`/repos/${repo}/git/trees`, { method: "POST", body: { base_tree: parent.tree.sha, tree: entries } });
    const commit = await this.call<{ sha: string; html_url: string }>(`/repos/${repo}/git/commits`, { method: "POST", body: { message, tree: tree.sha, parents: [parentSha] } });
    await this.call(`/repos/${repo}/git/refs/heads/${encodeRef(branch)}`, { method: "PATCH", body: { sha: commit.sha } });
    return { commitSha: commit.sha, url: commit.html_url, branch, added, changed, removed };
  }
}

/** A branch name in a URL path: slashes stay (`feature/x`), everything else is escaped. */
const encodeRef = (name: string): string => name.split("/").map(encodeURIComponent).join("/");
