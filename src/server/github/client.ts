import { createHash } from "node:crypto";

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** GitHub's per-field validation messages (422), kept apart so callers can tell "already exists" from "no commits". */
    readonly detail: string = "",
  ) {
    super(message);
  }
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export type Repo = { fullName: string; private: boolean; defaultBranch: string };
export type PushFile = { path: string; content: string; encoding: "utf8" | "base64" };
export type PullRequest = { number: number; url: string; existing: boolean };
export type PushResult = { commitSha: string; url: string; branch: string; added: number; changed: number; removed: number } | { unchanged: true };

const API = "https://api.github.com";
const REPO_PAGE = 100;
/** The most repositories listed (10 pages of 100): enough for large accounts without hammering the API. */
export const MAX_REPOS = 1000;
const MAX_REPO_PAGES = MAX_REPOS / REPO_PAGE;
const REPO_WAVE = 4;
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
    return (await this.callRaw<T>(path, init)).data;
  }

  private async callRaw<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<{ data: T; headers: Headers }> {
    const res = await this.fetchImpl(`${API}${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${this.token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "flutter-ui-studio", ...(init.body ? { "Content-Type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    if (!res.ok) {
      let message = res.statusText;
      let detail = "";
      try {
        const body = (await res.json()) as { message?: string; errors?: unknown };
        message = body.message ?? message;
        if (Array.isArray(body.errors)) detail = body.errors.map((e) => (typeof e === "string" ? e : (e as { message?: string } | null)?.message ?? "")).filter(Boolean).join("; ");
      } catch {}
      throw new GitHubError(res.status, message, detail);
    }
    return { data: (res.status === 204 ? null : await res.json()) as T, headers: res.headers };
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

  /**
   * Every repository the user can push to, up to `MAX_REPOS`. The first page says (Link header) how many pages exist, so the rest are
   * fetched in parallel; without that header pages go in small waves until a short one. `truncated` is true when the cap cut the list.
   */
  async repos(): Promise<{ repos: Repo[]; truncated: boolean }> {
    type Raw = { full_name: string; private: boolean; default_branch: string; permissions?: { push?: boolean } };
    const page = async (n: number) => {
      const { data, headers } = await this.callRaw<Raw[]>(`/user/repos?per_page=${REPO_PAGE}&sort=pushed&page=${n}`);
      return { data, last: lastPageOf(headers.get("link")) };
    };
    const first = await page(1);
    const batches: Raw[][] = [first.data];
    let truncated = false;
    if (first.data.length === REPO_PAGE) {
      if (first.last !== null) {
        const upto = Math.min(first.last, MAX_REPO_PAGES);
        truncated = first.last > MAX_REPO_PAGES;
        const rest = await Promise.all(Array.from({ length: Math.max(0, upto - 1) }, (_, i) => page(i + 2)));
        batches.push(...rest.map((r) => r.data));
      } else {
        let next = 2;
        let short = false;
        while (!short && next <= MAX_REPO_PAGES) {
          const wave = await Promise.all(Array.from({ length: Math.min(REPO_WAVE, MAX_REPO_PAGES - next + 1) }, (_, i) => page(next + i)));
          for (const w of wave) {
            batches.push(w.data);
            if (w.data.length < REPO_PAGE) short = true;
          }
          next += wave.length;
        }
        truncated = !short;
      }
    }
    const repos = batches.flat().filter((r) => r.permissions?.push !== false).map((r) => ({ fullName: r.full_name, private: r.private, defaultBranch: r.default_branch }));
    return { repos, truncated };
  }

  /**
   * Opens a pull request from `head` into `base` (both in `repo`). When one is already open for that branch it is returned instead
   * (`existing`); when the branch has nothing new the error says so plainly.
   */
  async openPullRequest(repo: string, input: { head: string; base: string; title: string; body?: string }): Promise<PullRequest> {
    try {
      const pr = await this.call<{ number: number; html_url: string }>(`/repos/${repo}/pulls`, { method: "POST", body: { title: input.title, head: input.head, base: input.base, body: input.body ?? "" } });
      return { number: pr.number, url: pr.html_url, existing: false };
    } catch (error) {
      if (!(error instanceof GitHubError) || error.status !== 422) throw error;
      const text = `${error.message} ${error.detail}`;
      if (/already exists/i.test(text)) {
        const owner = repo.split("/")[0] ?? "";
        const found = await this.call<{ number: number; html_url: string }[]>(`/repos/${repo}/pulls?head=${encodeURIComponent(`${owner}:${input.head}`)}&state=open`);
        const pr = found[0];
        if (pr) return { number: pr.number, url: pr.html_url, existing: true };
      }
      if (/no commits between/i.test(text)) throw new GitHubError(422, `There is nothing to open a pull request for: ${input.head} has no commits that ${input.base} does not already have.`);
      throw error;
    }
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

/** The number of the last page from a `Link` header (`<…&page=7>; rel="last"`), or `null` when there is none. */
function lastPageOf(link: string | null): number | null {
  const m = link?.match(/<([^>]+)>\s*;\s*rel="last"/);
  const n = m ? Number(new URL(m[1] ?? "", API).searchParams.get("page")) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}
