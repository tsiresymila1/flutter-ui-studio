"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { getSession, type SessionInfo } from "./api";

/**
 * With `STUDIO_AUTH=required` the studio asks for a GitHub sign-in before showing the editor. In every other mode (the default is
 * `optional`), and when the session endpoint cannot be reached, the editor opens straight away.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionInfo | "unreachable" | null>(null);
  useEffect(() => {
    let live = true;
    getSession()
      .then((s) => live && setSession(s))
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
  return (
    <main className="grid h-screen place-items-center p-6">
      <div className="grid max-w-sm gap-4 text-center">
        <div className="mx-auto flex items-center gap-2 text-sm font-semibold">
          <Logo /> Flutter UI Studio
        </div>
        <p className="text-xs leading-relaxed text-[var(--studio-muted)]">
          {session.configured ? "Sign in with GitHub to use the studio. Your projects stay in this browser; GitHub is used to push them to a repository." : "Sign-in is required, but GitHub is not set up on this server: set GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET and STUDIO_SESSION_SECRET (see .env.example)."}
        </p>
        {session.configured && (
          <a className="studio-btn studio-btn-primary justify-self-center" href="/api/auth/github/login">
            Sign in with GitHub
          </a>
        )}
      </div>
    </main>
  );
}
