import { authMode, githubConfig, type GitHubConfig } from "./config";
import { GitHubClient, GitHubError } from "./client";
import { readSession, type Session } from "./session";

export const json = (body: unknown, status = 200, headers: HeadersInit = {}): Response => Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** The configured integration and the signed-in user, or the response to send instead. */
export function authorize(request: Request): { config: GitHubConfig; session: Session } | Response {
  const config = githubConfig();
  if (!config) return json({ error: "GitHub is not configured on this server (see .env.example)." }, 503);
  const session = readSession(request, config.sessionSecret);
  if (!session) return json({ error: "Sign in with GitHub first." }, 401);
  return { config, session };
}

export const clientOf = (session: Session): GitHubClient => new GitHubClient(session.token);

/** A GitHub failure as a readable response (a revoked token asks the user to sign in again). */
export function failure(error: unknown): Response {
  if (error instanceof GitHubError) {
    if (error.status === 401) return json({ error: "Your GitHub sign-in expired. Sign in again." }, 401);
    const status = error.status === 403 || error.status === 404 || error.status === 409 || error.status === 422 ? error.status : 502;
    return json({ error: error.message }, status);
  }
  return json({ error: "Unexpected error talking to GitHub." }, 500);
}

export async function bodyOf(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

export { authMode };
