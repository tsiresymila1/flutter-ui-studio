import { describe, expect, it } from "vitest";
import { GitHubClient, GitHubError, gitBlobSha, isManaged, type Fetch } from "./client";
import { authMode, githubConfig } from "./config";
import { pushSchema, branchSchema } from "./schemas";
import { readSession, seal, sessionCookie, unseal, SESSION_COOKIE } from "./session";

/** A tiny in-memory GitHub: one repository with the Git Data endpoints the studio uses. */
function fakeGitHub(initial: Record<string, string>) {
  const blobs = new Map<string, Buffer>();
  const trees = new Map<string, Map<string, string>>(); // tree sha → path → blob sha
  const commits = new Map<string, { tree: string; parents: string[]; message: string }>();
  const refs = new Map<string, string>();
  const put = (bytes: Buffer) => {
    const sha = gitBlobSha(bytes);
    blobs.set(sha, bytes);
    return sha;
  };
  let n = 0;
  const makeTree = (files: Map<string, string>) => {
    const sha = `tree${(n += 1)}:${[...files].map(([p, s]) => `${p}=${s}`).sort().join(",")}`;
    trees.set(sha, files);
    return sha;
  };
  const makeCommit = (tree: string, parents: string[], message: string) => {
    const sha = `commit${(n += 1)}`;
    commits.set(sha, { tree, parents, message });
    return sha;
  };
  const root = makeCommit(makeTree(new Map(Object.entries(initial).map(([p, c]) => [p, put(Buffer.from(c))]))), [], "init");
  refs.set("main", root);
  const calls: string[] = [];

  const fetchImpl: Fetch = async (url, init) => {
    const path = url.replace("https://api.github.com/repos/o/r", "");
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push(`${method} ${path.split("?")[0]}`);
    const ok = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
    let m: RegExpMatchArray | null;
    if ((m = path.match(/^\/git\/ref\/heads\/(.+)$/))) {
      const sha = refs.get(decodeURIComponent(m[1]));
      return sha ? ok({ object: { sha } }) : ok({ message: "Not Found" }, 404);
    }
    if ((m = path.match(/^\/git\/commits\/(.+)$/))) return ok({ tree: { sha: commits.get(m[1])?.tree } });
    if ((m = path.match(/^\/git\/trees\/([^?]+)/))) return ok({ truncated: false, tree: [...(trees.get(m[1]) ?? [])].map(([p, sha]) => ({ path: p, type: "blob", sha })) });
    if (path === "/git/blobs") return ok({ sha: put(Buffer.from(body.content, body.encoding === "base64" ? "base64" : "utf8")) }, 201);
    if (path === "/git/trees") {
      const next = new Map(trees.get(body.base_tree));
      for (const e of body.tree) {
        if (e.sha === null) next.delete(e.path);
        else next.set(e.path, e.sha);
      }
      return ok({ sha: makeTree(next) }, 201);
    }
    if (path === "/git/commits") return ok({ sha: makeCommit(body.tree, body.parents, body.message), html_url: "https://github.com/o/r/commit/x" }, 201);
    if ((m = path.match(/^\/git\/refs\/heads\/(.+)$/)) && method === "PATCH") {
      refs.set(decodeURIComponent(m[1]), body.sha);
      return ok({});
    }
    return ok({ message: `unhandled ${method} ${path}` }, 500);
  };
  const files = (branch = "main") => Object.fromEntries([...(trees.get(commits.get(refs.get(branch) ?? "")?.tree ?? "") ?? [])].map(([p, s]) => [p, blobs.get(s)?.toString()]));
  return { fetchImpl, files, commitCount: () => commits.size, calls, head: () => commits.get(refs.get("main") ?? "") };
}

const f = (path: string, content: string) => ({ path, content, encoding: "utf8" as const });

describe("GitHubClient.push", () => {
  it("writes new and changed files, removes stale managed ones, and leaves everything else alone", async () => {
    const gh = fakeGitHub({ "lib/old.dart": "old", "lib/main.dart": "v1", "README.md": "r", "android/app/build.gradle": "keep", ".github/workflows/ci.yml": "keep", "docs/notes.md": "keep" });
    const client = new GitHubClient("t", gh.fetchImpl);
    const result = await client.push("o/r", "main", [f("lib/main.dart", "v2"), f("lib/new.dart", "n"), f("pubspec.yaml", "p"), f("README.md", "r")], "Update");
    expect(result).toMatchObject({ added: 2, changed: 1, removed: 1, branch: "main" });
    expect(gh.files()).toEqual({
      "lib/main.dart": "v2",
      "lib/new.dart": "n",
      "pubspec.yaml": "p",
      "README.md": "r",
      "android/app/build.gradle": "keep",
      ".github/workflows/ci.yml": "keep",
      "docs/notes.md": "keep",
    });
    expect(gh.head()).toMatchObject({ message: "Update", parents: [expect.stringMatching(/^commit/)] });
  });

  it("uploads only what changed and makes no commit when nothing did", async () => {
    const gh = fakeGitHub({ "lib/a.dart": "a", "lib/b.dart": "b" });
    const client = new GitHubClient("t", gh.fetchImpl);
    expect(await client.push("o/r", "main", [f("lib/a.dart", "a"), f("lib/b.dart", "b")], "same")).toEqual({ unchanged: true });
    expect(gh.calls.filter((c) => c.endsWith("/git/commits")).length).toBe(0);
    await client.push("o/r", "main", [f("lib/a.dart", "a"), f("lib/b.dart", "B")], "edit");
    expect(gh.calls.filter((c) => c === "POST /git/blobs").length).toBe(1);
  });

  it("sends images as base64 and reports GitHub errors with their status", async () => {
    const gh = fakeGitHub({});
    const client = new GitHubClient("t", gh.fetchImpl);
    const png = Buffer.from([137, 80, 78, 71, 0, 255]);
    await client.push("o/r", "main", [{ path: "assets/images/a.png", content: png.toString("base64"), encoding: "base64" }], "img");
    expect(Buffer.from(gh.files()["assets/images/a.png"] ?? "", "binary").length).toBeGreaterThan(0);
    await expect(client.push("o/r", "nope", [f("lib/x.dart", "x")], "m")).rejects.toMatchObject({ status: 404, message: "Not Found" });
    expect(new GitHubError(401, "x").status).toBe(401);
  });
});

describe("managed paths and request validation", () => {
  it("only a studio project's own files are managed", () => {
    for (const p of ["lib/main.dart", "test/widget_test.dart", "assets/images/a.png", ".studio/project.json", "pubspec.yaml", "README.md"]) expect(isManaged(p)).toBe(true);
    for (const p of [".github/workflows/ci.yml", "android/build.gradle", "ios/Runner.xcodeproj", "package.json", ".gitignore", "analysis_options.yaml"]) expect(isManaged(p)).toBe(false);
  });

  it("refuses paths outside a project, traversal, duplicates and bad names", () => {
    const body = (files: unknown[], extra = {}) => ({ repo: "o/r", branch: "main", message: "m", files, ...extra });
    const file = (path: string) => ({ path, content: "x", encoding: "utf8" });
    expect(pushSchema.safeParse(body([file("lib/a.dart")])).success).toBe(true);
    for (const path of [".github/workflows/x.yml", "../lib/a.dart", "/lib/a.dart", "lib//a.dart", "lib/../../x", "lib\\a.dart", "lib/./a.dart"]) expect(pushSchema.safeParse(body([file(path)])).success).toBe(false);
    expect(pushSchema.safeParse(body([file("lib/a.dart"), file("lib/a.dart")])).success).toBe(false);
    expect(pushSchema.safeParse(body([file("lib/a.dart")], { repo: "nope" })).success).toBe(false);
    expect(pushSchema.safeParse(body([file("lib/a.dart")], { message: "  " })).success).toBe(false);
    expect(pushSchema.safeParse(body([])).success).toBe(false);
    for (const b of ["main", "feature/x", "v1.2"]) expect(branchSchema.safeParse(b).success).toBe(true);
    for (const b of ["a..b", "/a", "a/", "a.lock", "a b", "a//b", ""]) expect(branchSchema.safeParse(b).success).toBe(false);
  });
});

describe("session cookie and configuration", () => {
  const secret = "a-long-enough-secret-value";
  const session = { token: "gho_secret", login: "octo", name: "Octo", avatar: "https://a/b.png" };

  it("seals and unseals, and rejects tampering, another key and expiry", () => {
    const sealed = seal({ a: "supersecretvalue" }, secret);
    expect(sealed).not.toContain("supersecretvalue");
    expect(unseal(sealed, secret)).toEqual({ a: "supersecretvalue" });
    expect(unseal(sealed, "another-secret-another-secret")).toBeNull();
    expect(unseal(`${sealed.slice(0, 40)}${sealed[40] === "A" ? "B" : "A"}${sealed.slice(41)}`, secret)).toBeNull();
    expect(unseal("short", secret)).toBeNull();
  });

  it("reads the session back from a cookie header, never in clear text, and ignores an expired one", () => {
    const header = sessionCookie(session, secret, true);
    expect(header).toContain("HttpOnly");
    expect(header).toContain("Secure");
    expect(header).toContain("SameSite=Lax");
    expect(header).not.toContain("gho_secret");
    const value = header.split(";")[0].slice(SESSION_COOKIE.length + 1);
    const request = new Request("http://x", { headers: { cookie: `other=1; ${SESSION_COOKIE}=${value}` } });
    expect(readSession(request, secret)).toEqual(session);
    expect(readSession(request, "another-secret-another-secret")).toBeNull();
    const expired = seal({ ...session, exp: Date.now() - 1 }, secret);
    expect(readSession(new Request("http://x", { headers: { cookie: `${SESSION_COOKIE}=${expired}` } }), secret)).toBeNull();
  });

  it("is unconfigured without the three variables, and the auth mode defaults to required only when GitHub is configured", () => {
    expect(githubConfig({ GITHUB_CLIENT_ID: "a" })).toBeNull();
    expect(githubConfig({ GITHUB_CLIENT_ID: "a", GITHUB_CLIENT_SECRET: "b", STUDIO_SESSION_SECRET: "short" })).toBeNull();
    expect(githubConfig({ GITHUB_CLIENT_ID: "a", GITHUB_CLIENT_SECRET: "b", STUDIO_SESSION_SECRET: secret })).toMatchObject({ scope: "repo", publicUrl: null });
    const configured = { GITHUB_CLIENT_ID: "a", GITHUB_CLIENT_SECRET: "b", STUDIO_SESSION_SECRET: secret };
    expect(authMode({})).toBe("optional");
    expect(authMode({ STUDIO_AUTH: "required" })).toBe("required");
    expect(authMode({ STUDIO_AUTH: "weird" })).toBe("optional");
    expect(authMode(configured)).toBe("required");
    expect(authMode({ ...configured, STUDIO_AUTH: "weird" })).toBe("required");
    expect(authMode({ ...configured, STUDIO_AUTH: "optional" })).toBe("optional");
    expect(authMode({ ...configured, STUDIO_AUTH: "off" })).toBe("off");
  });
});
