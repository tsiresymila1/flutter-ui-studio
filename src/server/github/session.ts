import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * The signed-in user, sealed in an httpOnly cookie (AES-256-GCM): the GitHub token never reaches the page. There is no session
 * store, so signing out only clears the cookie; the token itself can be revoked from GitHub's settings.
 */
export type Session = { token: string; login: string; name: string | null; avatar: string };

export const SESSION_COOKIE = "studio_session";
export const STATE_COOKIE = "studio_oauth_state";
const SESSION_TTL_S = 60 * 60 * 24 * 7;

const keyOf = (secret: string): Buffer => createHash("sha256").update(secret).digest();

export function seal(payload: unknown, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyOf(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

/** `null` for anything that was not sealed with this secret (tampered, truncated, another key). */
export function unseal<T>(value: string, secret: string): T | null {
  try {
    const raw = Buffer.from(value, "base64url");
    if (raw.length < 29) return null;
    const decipher = createDecipheriv("aes-256-gcm", keyOf(secret), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

export function cookieHeader(name: string, value: string, options: { maxAge: number; secure: boolean }): string {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${options.maxAge}${options.secure ? "; Secure" : ""}`;
}

export const sessionCookie = (session: Session, secret: string, secure: boolean): string => cookieHeader(SESSION_COOKIE, seal({ ...session, exp: Date.now() + SESSION_TTL_S * 1000 }, secret), { maxAge: SESSION_TTL_S, secure });
export const clearCookie = (name: string, secure: boolean): string => cookieHeader(name, "", { maxAge: 0, secure });

export function readSession(request: Request, secret: string): Session | null {
  const value = readCookie(request, SESSION_COOKIE);
  if (!value) return null;
  const data = unseal<Session & { exp: number }>(value, secret);
  if (!data || typeof data.token !== "string" || typeof data.login !== "string" || !(data.exp > Date.now())) return null;
  return { token: data.token, login: data.login, name: data.name ?? null, avatar: data.avatar ?? "" };
}
