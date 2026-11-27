"use client";

import { ExternalLink, LogOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { getSession, signOut, type SessionInfo } from "./api";

type User = NonNullable<SessionInfo["user"]>;

/** Round avatar; initials when there is no picture or it fails to load. */
function Avatar({ user, size }: { user: User; size: number }) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size };
  if (user.avatar && !failed) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={user.avatar} alt="" style={style} className="rounded-full object-cover" onError={() => setFailed(true)} />;
  }
  return (
    <span aria-hidden style={{ ...style, fontSize: size * 0.42 }} className="grid place-items-center rounded-full bg-[var(--studio-accent-soft)] font-semibold uppercase text-[var(--studio-accent)]">
      {(user.name || user.login).slice(0, 2)}
    </span>
  );
}

/** Who is signed in, as an avatar menu for the toolbar. Renders nothing when nobody is (the studio is also usable signed out). */
export function UserMenu() {
  const [user, setUser] = useState<SessionInfo["user"]>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const confirmRef = useRef<HTMLDialogElement>(null);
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
  const item = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--studio-accent-soft)]";
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="grid h-7 w-7 place-items-center rounded-full border border-[var(--studio-border)]" aria-label={`Account: ${user.login}`} aria-haspopup="menu" aria-expanded={open} title={user.name ? `${user.name} (@${user.login})` : `@${user.login}`}>
            <Avatar user={user} size={24} />
          </button>
        </PopoverTrigger>
        {open && (
          <PopoverContent align="end" role="menu" aria-label="Account" className="w-60 p-1">
            <div className="flex items-center gap-2 px-2 py-2">
              <Avatar user={user} size={32} />
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold">{user.name || user.login}</div>
                <div className="truncate text-[11px] text-[var(--studio-muted)]">@{user.login}</div>
              </div>
            </div>
            <div className="my-1 border-t border-[var(--studio-border)]" role="separator" />
            <a role="menuitem" className={item} href={`https://github.com/${encodeURIComponent(user.login)}`} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
              <ExternalLink size={13} aria-hidden /> View GitHub profile
            </a>
            <button
              role="menuitem"
              type="button"
              className={item}
              onClick={() => {
                setOpen(false);
                confirmRef.current?.showModal();
              }}
            >
              <LogOut size={13} aria-hidden /> Sign out
            </button>
          </PopoverContent>
        )}
      </Popover>
      <dialog
        ref={confirmRef}
        aria-labelledby="signout-title"
        className="m-auto w-[min(360px,96vw)] rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-4 text-[var(--studio-text)] backdrop:bg-black/60"
      >
        <h2 id="signout-title" className="text-sm font-semibold">
          Sign out?
        </h2>
        <p className="mt-1 text-xs text-[var(--studio-muted)]">Your projects stay in this browser.</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="studio-btn studio-btn-border" autoFocus onClick={() => confirmRef.current?.close()}>
            Cancel
          </button>
          <button
            type="button"
            className="studio-btn studio-btn-primary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              // Reload afterwards: with sign-in required the gate then shows the login page.
              void signOut().then(() => window.location.reload(), () => setBusy(false));
            }}
          >
            Sign out
          </button>
        </div>
      </dialog>
    </>
  );
}
