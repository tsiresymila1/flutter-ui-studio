import { describe, expect, it, vi } from "vitest";
import { GitHubClient, GitHubError, MAX_REPOS, type Fetch } from "./client";
import { pullRequestSchema } from "./schemas";

const repoRow = (i: number, push = true) => ({ full_name: `o/r${i}`, private: false, default_branch: "main", permissions: { push } });
const pageOf = (n: number, size: number) => Array.from({ length: size }, (_, i) => repoRow((n - 1) * 100 + i));

/** `total` repositories served 100 per page, with or without a Link header. */
function reposApi(total: number, withLink: boolean) {
  const pages: number[] = [];
  const last = Math.ceil(total / 100);
  const fetchImpl: Fetch = async (url) => {
    const page = Number(new URL(url).searchParams.get("page"));
    pages.push(page);
    const size = Math.max(0, Math.min(100, total - (page - 1) * 100));
    const headers: Record<string, string> = withLink && last > 1 ? { link: `<https://api.github.com/user/repos?per_page=100&page=2>; rel="next", <https://api.github.com/user/repos?per_page=100&page=${last}>; rel="last"` } : {};
    return new Response(JSON.stringify(pageOf(page, size)), { status: 200, headers });
  };
  return { fetchImpl, pages };
}

describe("GitHubClient.repos pagination", () => {
  it("lists everything past 300, fetching the remaining pages in parallel from the Link header", async () => {
    const api = reposApi(450, true);
    const out = await new GitHubClient("t", api.fetchImpl).repos();
    expect(out.repos).toHaveLength(450);
    expect(out.truncated).toBe(false);
    expect(api.pages.sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it("stops at one request for a short first page", async () => {
    const api = reposApi(42, true);
    expect((await new GitHubClient("t", api.fetchImpl).repos()).repos).toHaveLength(42);
    expect(api.pages).toEqual([1]);
  });

  it("caps at the limit and says so, without fetching beyond it", async () => {
    const api = reposApi(1500, true);
    const out = await new GitHubClient("t", api.fetchImpl).repos();
    expect(out.repos).toHaveLength(MAX_REPOS);
    expect(out.truncated).toBe(true);
    expect(Math.max(...api.pages)).toBe(10);
  });

  it("without a Link header pages go in waves until a short page, and the cap still applies", async () => {
    const short = reposApi(530, false);
    const out = await new GitHubClient("t", short.fetchImpl).repos();
    expect(out.repos).toHaveLength(530);
    expect(out.truncated).toBe(false);
    const big = reposApi(2000, false);
    const capped = await new GitHubClient("t", big.fetchImpl).repos();
    expect(capped.repos).toHaveLength(MAX_REPOS);
    expect(capped.truncated).toBe(true);
    expect(Math.max(...big.pages)).toBe(10);
  });

  it("hides repositories the user cannot push to", async () => {
    const fetchImpl: Fetch = async () => new Response(JSON.stringify([repoRow(1), repoRow(2, false)]));
    expect((await new GitHubClient("t", fetchImpl).repos()).repos.map((r) => r.fullName)).toEqual(["o/r1"]);
  });
});

describe("GitHubClient.openPullRequest", () => {
  const input = { head: "feature/x", base: "main", title: "T", body: "B" };
  const validation = (message: string) => new Response(JSON.stringify({ message: "Validation Failed", errors: [{ message }] }), { status: 422 });

  it("creates the pull request with head, base, title and body", async () => {
    const fetchImpl = vi.fn<Fetch>(async () => new Response(JSON.stringify({ number: 7, html_url: "https://github.com/o/r/pull/7" }), { status: 201 }));
    expect(await new GitHubClient("t", fetchImpl).openPullRequest("o/r", input)).toEqual({ number: 7, url: "https://github.com/o/r/pull/7", existing: false });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://api.github.com/repos/o/r/pulls");
    expect(JSON.parse(String(init?.body))).toEqual({ title: "T", head: "feature/x", base: "main", body: "B" });
  });

  it("returns the open pull request when one already exists", async () => {
    const urls: string[] = [];
    const fetchImpl: Fetch = async (url, init) => {
      urls.push(`${init?.method ?? "GET"} ${url}`);
      return init?.method === "POST" ? validation("A pull request already exists for o:feature/x.") : new Response(JSON.stringify([{ number: 3, html_url: "https://github.com/o/r/pull/3" }]));
    };
    expect(await new GitHubClient("t", fetchImpl).openPullRequest("o/r", input)).toEqual({ number: 3, url: "https://github.com/o/r/pull/3", existing: true });
    expect(urls[1]).toBe(`GET https://api.github.com/repos/o/r/pulls?head=${encodeURIComponent("o:feature/x")}&state=open`);
  });

  it("explains when there are no commits between the branches, and passes other errors through", async () => {
    const none: Fetch = async () => validation("No commits between main and feature/x");
    await expect(new GitHubClient("t", none).openPullRequest("o/r", input)).rejects.toMatchObject({ status: 422, message: expect.stringMatching(/nothing to open a pull request for/) });
    const other: Fetch = async () => new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
    await expect(new GitHubClient("t", other).openPullRequest("o/r", input)).rejects.toBeInstanceOf(GitHubError);
  });
});

describe("pullRequestSchema", () => {
  it("needs valid names, a title and two different branches", () => {
    const ok = { repo: "o/r", head: "feature/x", base: "main", title: " Hi " };
    expect(pullRequestSchema.safeParse(ok).data?.title).toBe("Hi");
    for (const bad of [{ ...ok, head: "main" }, { ...ok, title: " " }, { ...ok, repo: "nope" }, { ...ok, head: "a..b" }, { ...ok, extra: 1 }]) expect(pullRequestSchema.safeParse(bad).success).toBe(false);
  });
});
