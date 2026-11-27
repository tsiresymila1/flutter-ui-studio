/** Environment of the GitHub integration (see `.env.example`). Read on each call so tests can change it. */
type Env = Record<string, string | undefined>;
export type AuthMode = "off" | "optional" | "required";

/**
 * `STUDIO_AUTH=off|optional|required` always wins. Without it the studio asks for the GitHub sign-in (`required`) as soon as GitHub is
 * configured, and stays open (`optional`) when it is not, so a fresh clone still opens.
 */
export function authMode(env: Env = process.env): AuthMode {
  const mode = env.STUDIO_AUTH;
  if (mode === "off" || mode === "optional" || mode === "required") return mode;
  return githubConfig(env) ? "required" : "optional";
}

export type GitHubConfig = { clientId: string; clientSecret: string; sessionSecret: string; scope: string; publicUrl: string | null };

/** `null` until the OAuth app is configured: the sign-in and push features then explain what is missing instead of failing. */
export function githubConfig(env: Env = process.env): GitHubConfig | null {
  const { GITHUB_CLIENT_ID: clientId, GITHUB_CLIENT_SECRET: clientSecret, STUDIO_SESSION_SECRET: sessionSecret } = env;
  if (!clientId || !clientSecret || !sessionSecret || sessionSecret.length < 16) return null;
  return { clientId, clientSecret, sessionSecret, scope: env.GITHUB_SCOPE || "repo", publicUrl: env.STUDIO_PUBLIC_URL?.replace(/\/$/, "") || null };
}

/** The studio's own origin, for the OAuth redirect: `STUDIO_PUBLIC_URL` when set (behind a proxy), else the request's. */
export const originOf = (request: Request, config: GitHubConfig): string => config.publicUrl ?? new URL(request.url).origin;
export const isSecure = (request: Request, config: GitHubConfig): boolean => (config.publicUrl ?? new URL(request.url).origin).startsWith("https:");
