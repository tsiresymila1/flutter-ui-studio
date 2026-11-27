"use client";

import { Github } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { getSession, type SessionInfo } from "./api";

/** What the OAuth callback reports in `/?github=…` when the sign-in did not work. */
const CALLBACK_ERRORS: Record<string, string> = {
  denied: "GitHub sign-in was cancelled. Try again when you are ready.",
  "invalid-state": "The sign-in link expired or was opened in another browser. Start again from here.",
  failed: "GitHub did not accept the sign-in. Try again, and check the OAuth App settings if it keeps failing.",
};

/** Reads (and removes from the address bar) the `github` result the callback left in the URL. */
function takeCallbackResult(): { error: string | null } {
  try {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("github");
    if (result === null) return { error: null };
    url.searchParams.delete("github");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    return { error: CALLBACK_ERRORS[result] ?? null };
  } catch {
    return { error: null };
  }
}

/**
 * The login page. GitHub is the only way in and there is no user database: the first sign-in is the registration.
 * With `STUDIO_AUTH=required` (the default once GitHub is configured) nothing but this page shows until someone is signed in. In the
 * other modes, and when the session endpoint cannot be reached, the editor opens straight away.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionInfo | "unreachable" | null>(null);
  const [callbackError, setCallbackError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const { error } = takeCallbackResult();
    getSession()
      .then((s) => {
        if (!live) return;
        setCallbackError(error);
        setSession(s);
      })
      .catch(() => live && setSession("unreachable"));
    return () => {
      live = false;
    };
  }, []);

  if (session === null) {
    return (
      <div className="grid h-screen place-items-center text-xs text-[var(--studio-muted)]" role="status">
        Loading…
      </div>
    );
  }
  if (session === "unreachable" || session.mode !== "required" || session.user) return <>{children}</>;
  return <LoginPage configured={session.configured} error={callbackError} />;
}

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--studio-accent)]";

function LoginPage({ configured, error }: { configured: boolean; error: string | null }) {
  useEffect(() => {
    const previous = document.title;
    document.title = "Sign in · Flutter UI Studio";
    return () => {
      document.title = previous;
    };
  }, []);
  return (
    <main className="grid min-h-screen place-items-center px-6 py-10" aria-labelledby="login-title">
      <div className="grid w-full max-w-[22rem] gap-6">
        <header className="grid justify-items-center gap-3 text-center">
          <Logo size={48} />
          <div className="grid gap-1">
            <h1 id="login-title" className="text-lg font-semibold tracking-tight">
              Flutter UI Studio
            </h1>
            <p className="text-xs leading-relaxed text-[var(--studio-muted)]">Design Flutter screens visually, export clean Dart code.</p>
          </div>
        </header>

        {error && (
          <p role="alert" className="rounded-md border border-[var(--studio-danger)] px-3 py-2 text-xs leading-relaxed text-[var(--studio-danger)]">
            {error}
          </p>
        )}

        {configured ? (
          <div className="grid gap-3">
            <a className={`studio-btn studio-btn-primary !h-10 !text-sm ${focusRing}`} href="/api/auth/github/login">
              <Github size={16} aria-hidden /> Continue with GitHub
            </a>
            <p className="text-center text-xs leading-relaxed text-[var(--studio-muted)]">
              Signing in creates your account the first time. Your projects stay in this browser; GitHub is only used to sign you in and to push projects to a repository.
            </p>
          </div>
        ) : (
          <section aria-labelledby="login-setup" className="grid gap-2 rounded-md border border-[var(--studio-border)] bg-[var(--studio-panel)] p-4 text-xs leading-relaxed">
            <h2 id="login-setup" className="text-sm font-semibold">
              GitHub sign-in is not set up
            </h2>
            <p className="text-[var(--studio-muted)]">
              This server requires a sign-in, but there is no GitHub OAuth App configured. Create one (callback URL <code>/api/auth/github/callback</code>), set these variables and restart:
            </p>
            <ul className="grid gap-0.5 font-mono text-[11px]">
              <li>GITHUB_CLIENT_ID</li>
              <li>GITHUB_CLIENT_SECRET</li>
              <li>STUDIO_SESSION_SECRET</li>
            </ul>
            <p className="text-[var(--studio-muted)]">
              See <code>.env.example</code>. Set <code>STUDIO_AUTH=optional</code> to open the studio without signing in.
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
