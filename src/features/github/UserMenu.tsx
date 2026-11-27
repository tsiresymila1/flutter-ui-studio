"use client";

import { LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { getSession, signOut, type SessionInfo } from "./api";

/** Who is signed in, with a Sign out, for the toolbar. Renders nothing when nobody is (the studio is also usable signed out). */
export function UserMenu() {
  const [user, setUser] = useState<SessionInfo["user"]>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    getSession()
      .then((s) => live && setUser(s.user))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!user) return null;
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Account">
      <span className="flex min-w-0 items-center gap-1.5 px-1 text-xs" title={user.name ? `${user.name} (@${user.login})` : `@${user.login}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {user.avatar ? <img src={user.avatar} alt="" width={20} height={20} className="rounded-full" /> : <span aria-hidden className="grid h-5 w-5 place-items-center rounded-full bg-[var(--studio-accent-soft)] text-[10px] font-semibold uppercase">{user.login.slice(0, 1)}</span>}
        <span className="hidden max-w-24 truncate 2xl:inline">{user.login}</span>
      </span>
      <button
        type="button"
        className="studio-btn studio-icon-btn"
        aria-label="Sign out"
        title="Sign out"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          // Reload afterwards: with sign-in required the gate then shows the login page.
          void signOut().then(() => window.location.reload(), () => setBusy(false));
        }}
      >
        <LogOut size={13} aria-hidden />
      </button>
    </div>
  );
}
