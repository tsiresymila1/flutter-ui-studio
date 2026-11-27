"use client";

import dynamic from "next/dynamic";
import { AuthGate } from "@/features/github/AuthGate";

/** The editor is browser-only (IndexedDB, random IDs), so it is never server-rendered. */
const EditorShell = dynamic(() => import("@/features/editor/EditorShell").then((m) => m.EditorShell), {
  ssr: false,
  loading: () => (
    <div className="grid h-screen place-items-center text-xs text-[var(--studio-muted)]" role="status">
      Loading editor…
    </div>
  ),
});

export function EditorLoader() {
  return (
    <AuthGate>
      <EditorShell />
    </AuthGate>
  );
}
