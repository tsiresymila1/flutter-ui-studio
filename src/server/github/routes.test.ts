import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as callback } from "@/app/api/auth/github/callback/route";
import { GET as login } from "@/app/api/auth/github/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as sessionRoute } from "@/app/api/auth/session/route";
import { GET as branches } from "@/app/api/github/branches/route";
import { POST as pullRequest } from "@/app/api/github/pull-request/route";
import { POST as push } from "@/app/api/github/push/route";
import { GET as repos } from "@/app/api/github/repos/route";
import type { Fetch } from "./client";
import { SESSION_COOKIE, STATE_COOKIE, sessionCookie } from "./session";

const SECRET = "a-long-enough-secret-value";
const configure = () => {
  vi.stubEnv("GITHUB_CLIENT_ID", "cid");
  vi.stubEnv("GITHUB_CLIENT_SECRET", "csecret");
  vi.stubEnv("STUDIO_SESSION_SECRET", SECRET);
};
const cookieOf = (header: string) => header.split(";")[0];
const signedInHeaders = () => ({ cookie: cookieOf(sessionCookie({ token: "tok", login: "octo", name: null, avatar: "" }, SECRET, false)) });
const post = (body: unknown, headers: Record<string, string> = {}) => new Request("http://studio.test/api/github/push", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.stubEnv("GITHUB_CLIENT_ID", "");
  vi.stubEnv("GITHUB_CLIENT_SECRET", "");
  vi.stubEnv("STUDIO_SESSION_SECRET", "");
  vi.stubEnv("STUDIO_AUTH", "");
  vi.stubEnv("STUDIO_PUBLIC_URL", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("auth routes", () => {
  it("reports the mode and an unconfigured server, never a token", async () => {
    expect(await (await sessionRoute(new Request("http://studio.test/api/auth/session"))).json()).toEqual({ mode: "optional", configured: false, user: null });
    configure();
    vi.stubEnv("STUDIO_AUTH", "required");
    const res = await sessionRoute(new Request("http://studio.test/api/auth/session", { headers: signedInHeaders() }));
    const body = await res.json();
    expect(body).toEqual({ mode: "required", configured: true, user: { login: "octo", name: null, avatar: "" } });
    expect(JSON.stringify(body)).not.toContain("tok");
  });

  it("defaults to required once GitHub is configured, and an explicit STUDIO_AUTH still wins", async () => {
    configure();
    expect((await (await sessionRoute(new Request("http://studio.test/api/auth/session"))).json()).mode).toBe("required");
    vi.stubEnv("STUDIO_AUTH", "optional");
    expect((await (await sessionRoute(new Request("http://studio.test/api/auth/session"))).json()).mode).toBe("optional");
  });

  it("login redirects to GitHub with the callback, scope and a state that is also set as a cookie; 503 when unconfigured", async () => {
    expect((await login(new Request("http://studio.test/api/auth/github/login"))).status).toBe(503);
    configure();
    const res = await login(new Request("http://studio.test/api/auth/github/login"));
    expect(res.status).toBe(302);
    const url = new URL(res.headers.get("location") ?? "");
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("cid");
    expect(url.searchParams.get("redirect_uri")).toBe("http://studio.test/api/auth/github/callback");
    expect(url.searchParams.get("scope")).toBe("repo");
    const state = url.searchParams.get("state");
    expect(state).toMatch(/^[0-9a-f]{32}$/);
    expect(res.headers.get("set-cookie")).toContain(`${STATE_COOKIE}=${state}`);
    expect(res.headers.get("set-cookie")).toContain("HttpOnly");
  });

  it("callback refuses a missing or mismatched state and never calls GitHub", async () => {
    configure();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    for (const headers of [{} as Record<string, string>, { cookie: `${STATE_COOKIE}=other` }]) {
      const res = await callback(new Request("http://studio.test/api/auth/github/callback?code=c&state=s", { headers }));
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("http://studio.test/?github=invalid-state");
      expect(res.headers.getSetCookie().join(";")).not.toContain(SESSION_COOKIE);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("callback exchanges the code, stores the sealed session, and clears the state cookie", async () => {
    configure();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => (url.includes("access_token") ? Response.json({ access_token: "gho_x" }) : Response.json({ login: "octo", name: "Octo", avatar_url: "https://a/b" }))),
    );
    const res = await callback(new Request("http://studio.test/api/auth/github/callback?code=c&state=s", { headers: { cookie: `${STATE_COOKIE}=s` } }));
    expect(res.headers.get("location")).toBe("http://studio.test/?github=connected");
    const cookies = res.headers.getSetCookie();
    expect(cookies.some((c) => c.startsWith(`${SESSION_COOKIE}=`) && c.includes("HttpOnly"))).toBe(true);
    expect(cookies.join(";")).not.toContain("gho_x");
    expect(cookies.some((c) => c.startsWith(`${STATE_COOKIE}=;`))).toBe(true);
  });

  it("logout clears the session cookie", async () => {
    configure();
    const res = await logout(new Request("http://studio.test/api/auth/logout", { method: "POST" }));
    expect(res.headers.get("set-cookie")).toContain(`${SESSION_COOKIE}=;`);
  });
});

describe("github routes", () => {
  it("answer 503 when unconfigured and 401 when signed out", async () => {
    expect((await repos(new Request("http://studio.test/api/github/repos"))).status).toBe(503);
    configure();
    expect((await repos(new Request("http://studio.test/api/github/repos"))).status).toBe(401);
    expect((await push(post({}))).status).toBe(401);
  });

  it("validates input before talking to GitHub", async () => {
    configure();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const headers = signedInHeaders();
    expect((await branches(new Request("http://studio.test/api/github/branches?repo=nope", { headers }))).status).toBe(400);
    const bad = { repo: "o/r", branch: "main", message: "m", files: [{ path: ".github/workflows/x.yml", content: "x", encoding: "utf8" }] };
    const res = await push(post(bad, headers));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/not part of a studio project/);
    expect((await push(new Request("http://studio.test/api/github/push", { method: "POST", headers, body: "not json" }))).status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("maps a GitHub failure to a readable message, and a revoked token to 401", async () => {
    configure();
    const ok = { repo: "o/r", branch: "main", message: "m", files: [{ path: "lib/a.dart", content: "x", encoding: "utf8" }] };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ message: "Not Found" }, { status: 404 })));
    const missing = await push(post(ok, signedInHeaders()));
    expect(missing.status).toBe(404);
    expect((await missing.json()).error).toBe("Not Found");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ message: "Bad credentials" }, { status: 401 })));
    const expired = await push(post(ok, signedInHeaders()));
    expect(expired.status).toBe(401);
    expect((await expired.json()).error).toMatch(/sign in again/i);
  });

  it("opens a pull request with the user's token, validates first, and never returns the token", async () => {
    expect((await pullRequest(post({}))).status).toBe(503);
    configure();
    expect((await pullRequest(post({}))).status).toBe(401);
    const spy = vi.fn<Fetch>(async () => Response.json({ number: 9, html_url: "https://github.com/o/r/pull/9" }, { status: 201 }));
    vi.stubGlobal("fetch", spy);
    const headers = signedInHeaders();
    expect((await pullRequest(post({ repo: "o/r", head: "main", base: "main", title: "t" }, headers))).status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
    const res = await pullRequest(post({ repo: "o/r", head: "feature/x", base: "main", title: "Add" }, headers));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toEqual({ number: 9, url: "https://github.com/o/r/pull/9", existing: false });
    expect(JSON.stringify(body)).not.toContain("tok");
    expect((spy.mock.calls[0]?.[1]?.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });
});
