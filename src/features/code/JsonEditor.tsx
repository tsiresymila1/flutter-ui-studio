"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), { ssr: false });

/** Monaco JSON editor with the same offline fallback as the Dart body editor. */
export function JsonEditor({ value, onChange, label }: { value: string; onChange: (next: string) => void; label: string }) {
  const [failed, setFailed] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => !mounted && setFailed(true), 6000);
    return () => clearTimeout(timer);
  }, [mounted]);
  if (failed) {
    return <textarea aria-label={label} spellCheck={false} className="studio-input h-full min-h-0 w-full resize-none font-mono text-xs leading-5" value={value} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <MonacoEditor
      height="100%"
      language="json"
      theme="vs-dark"
      value={value}
      loading={<pre className="p-3 font-mono text-xs text-[var(--studio-muted)]">Loading editor…</pre>}
      onMount={() => setMounted(true)}
      onChange={(next) => onChange(next ?? "")}
      options={{
        minimap: { enabled: false },
        fontSize: 12,
        lineHeight: 19,
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        tabSize: 2,
        scrollBeyondLastLine: false,
        automaticLayout: true,
        formatOnPaste: true,
        bracketPairColorization: { enabled: true },
        renderWhitespace: "selection",
        ariaLabel: label,
      }}
    />
  );
}
