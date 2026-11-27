import { authMode, githubConfig } from "@/server/github/config";
import { json } from "@/server/github/http";
import { readSession } from "@/server/github/session";

/** What the page may know: the sign-in mode, whether GitHub is set up, and who is signed in (never the token). */
export async function GET(request: Request): Promise<Response> {
  const config = githubConfig();
  const session = config ? readSession(request, config.sessionSecret) : null;
  return json({ mode: authMode(), configured: config !== null, user: session ? { login: session.login, name: session.name, avatar: session.avatar } : null });
}
