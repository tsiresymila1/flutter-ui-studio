import { githubConfig, isSecure } from "@/server/github/config";
import { json } from "@/server/github/http";
import { SESSION_COOKIE, clearCookie } from "@/server/github/session";

export async function POST(request: Request): Promise<Response> {
  const config = githubConfig();
  return json({ ok: true }, 200, config ? { "Set-Cookie": clearCookie(SESSION_COOKIE, isSecure(request, config)) } : {});
}
