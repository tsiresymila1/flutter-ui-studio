import { randomBytes } from "node:crypto";
import { githubConfig, isSecure, originOf } from "@/server/github/config";
import { STATE_COOKIE, cookieHeader } from "@/server/github/session";

/** Starts the OAuth flow: remember a random `state` in a cookie (CSRF), then go to GitHub. */
export async function GET(request: Request): Promise<Response> {
  const config = githubConfig();
  if (!config) return Response.json({ error: "GitHub is not configured on this server (see .env.example)." }, { status: 503 });
  const state = randomBytes(16).toString("hex");
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", `${originOf(request, config)}/api/auth/github/callback`);
  url.searchParams.set("scope", config.scope);
  url.searchParams.set("state", state);
  return new Response(null, { status: 302, headers: { Location: url.toString(), "Set-Cookie": cookieHeader(STATE_COOKIE, state, { maxAge: 600, secure: isSecure(request, config) }) } });
}
