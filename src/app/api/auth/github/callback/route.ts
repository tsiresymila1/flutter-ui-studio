import { githubConfig, isSecure, originOf } from "@/server/github/config";
import { GitHubClient } from "@/server/github/client";
import { STATE_COOKIE, clearCookie, readCookie, sessionCookie } from "@/server/github/session";

/** GitHub sends the user back here with a `code`: exchange it for a token, store it sealed in the session cookie. */
export async function GET(request: Request): Promise<Response> {
  const config = githubConfig();
  if (!config) return Response.json({ error: "GitHub is not configured on this server." }, { status: 503 });
  const origin = originOf(request, config);
  const secure = isSecure(request, config);
  const back = (query: string, headers: string[] = []) => {
    const h = new Headers({ Location: `${origin}/?${query}` });
    for (const cookie of headers) h.append("Set-Cookie", cookie);
    return new Response(null, { status: 302, headers: h });
  };

  const params = new URL(request.url).searchParams;
  const state = params.get("state");
  const code = params.get("code");
  const expected = readCookie(request, STATE_COOKIE);
  if (params.get("error")) return back("github=denied", [clearCookie(STATE_COOKIE, secure)]);
  if (!code || !state || !expected || state !== expected) return back("github=invalid-state", [clearCookie(STATE_COOKIE, secure)]);

  try {
    const res = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, code, redirect_uri: `${origin}/api/auth/github/callback` }),
    });
    const data = (await res.json()) as { access_token?: string };
    if (!data.access_token) return back("github=failed", [clearCookie(STATE_COOKIE, secure)]);
    const user = await new GitHubClient(data.access_token).user();
    return back("github=connected", [sessionCookie({ token: data.access_token, login: user.login, name: user.name, avatar: user.avatar_url }, config.sessionSecret, secure), clearCookie(STATE_COOKIE, secure)]);
  } catch {
    return back("github=failed", [clearCookie(STATE_COOKIE, secure)]);
  }
}
