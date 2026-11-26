"use client";

import dynamic from "next/dynamic";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { addFunction, updateFunction } from "@/core/commands";
import { FUNCTION_IMPORT_LIMIT, functionBodyError, functionImportError, functionsOf } from "@/core/document";
import { selectDoc, useEditorStore, type EditorState } from "@/features/editor/store";
import { useFunctionSignature } from "./useFunctionSignature";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), { ssr: false });

/** Dart body editor: Monaco when it loads (CDN), a plain textarea otherwise. */
function BodyEditor({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [failed, setFailed] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => !mounted && setFailed(true), 6000);
    return () => clearTimeout(t);
  }, [mounted]);
  if (failed) {
    return <textarea aria-label={label} spellCheck={false} className="studio-input h-full min-h-0 w-full resize-none font-mono text-xs leading-5" value={value} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <MonacoEditor
      height="100%"
      language="dart"
      theme="vs-dark"
      value={value}
      loading={<pre className="p-3 font-mono text-xs text-[var(--studio-muted)]">Loading editor…</pre>}
      onMount={() => setMounted(true)}
      onChange={(v) => onChange(v ?? "")}
      options={{ minimap: { enabled: false }, fontSize: 13, scrollBeyondLastLine: false, automaticLayout: true, ariaLabel: label, tabSize: 2 }}
    />
  );
}

/**
 * Edits the Dart body and imports of one function. Valid edits are saved as you type (one undo step per burst); a draft the
 * studio can see is structurally broken is kept here with the reason and is not saved. The studio does not compile Dart.
 */
export function FunctionEditorDialog({ name, open, onClose }: { name: string; open: boolean; onClose: () => void }) {
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const ref = useRef<HTMLDialogElement>(null);
  const def = functionsOf(doc).find((f) => f.name === name);
  const signature = useFunctionSignature(doc, name, open);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="function-title"
      className="m-auto h-[min(680px,92vh)] w-[min(860px,96vw)] rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-0 text-[var(--studio-text)] backdrop:bg-black/60"
      onClose={onClose}
    >
      {open && (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--studio-border)] px-4 py-2.5">
            <div className="min-w-0">
              <h2 id="function-title" className="text-sm font-semibold">
                Function <code>{name}</code>
              </h2>
              <p className="truncate font-mono text-[11px] text-[var(--studio-muted)]" title={signature}>
                {signature} {"{ … }"}
              </p>
            </div>
            <button type="button" className="studio-btn studio-icon-btn" aria-label="Close function editor" onClick={onClose}>
              <X size={15} aria-hidden />
            </button>
          </div>
          {def ? <Body key={def.id} id={def.id} body={def.body} imports={def.imports ?? []} run={run} onClose={onClose} /> : <Missing name={name} run={run} />}
        </div>
      )}
    </dialog>
  );
}

function Missing({ name, run }: { name: string; run: EditorState["run"] }) {
  return (
    <div className="m-auto grid max-w-sm gap-3 p-6 text-center text-sm">
      <p className="text-[var(--studio-muted)]">
        <code>{name}</code> has no body yet: the export writes an empty stub with a TODO comment. Write the function here and it is kept with your project and exported into the right feature.
      </p>
      <button type="button" className="studio-btn studio-btn-border justify-self-center" onClick={() => void run((d) => addFunction(d, { name }))}>
        Write function body
      </button>
    </div>
  );
}

function Body({ id, body, imports, run, onClose }: { id: string; body: string; imports: string[]; run: EditorState["run"]; onClose: () => void }) {
  const [draft, setDraft] = useState(body);
  const [importsDraft, setImportsDraft] = useState(imports.join("\n"));
  const bodyError = functionBodyError(draft);
  const importList = importsDraft.split("\n").map((l) => l.trim()).filter(Boolean);
  const importError = importList.length > FUNCTION_IMPORT_LIMIT ? `At most ${FUNCTION_IMPORT_LIMIT} imports` : (importList.map(functionImportError).find(Boolean) ?? null);
  const unsaved = bodyError !== null || importError !== null;

  const editBody = (value: string) => {
    setDraft(value);
    if (functionBodyError(value) === null) void run((d) => updateFunction(d, id, { body: value }));
  };
  const editImports = (value: string) => {
    setImportsDraft(value);
    const list = value.split("\n").map((l) => l.trim()).filter(Boolean);
    if (list.length <= FUNCTION_IMPORT_LIMIT && list.every((u) => functionImportError(u) === null)) void run((d) => updateFunction(d, id, { imports: list }));
  };

  return (
    <>
      <div className="min-h-0 flex-1 border-b border-[var(--studio-border)]">
        <BodyEditor value={draft} onChange={editBody} label="Function body (Dart)" />
      </div>
      <div className="grid gap-2 p-3">
        <div className="grid grid-cols-[1fr_auto] items-start gap-3">
          <div className="grid gap-1">
            <label htmlFor="function-imports" className="text-xs text-[var(--studio-muted)]">
              Imports, one per line (<code>dart:async</code>, <code>package:http/http.dart</code>). Packages are added to the pubspec.
            </label>
            <textarea id="function-imports" rows={2} spellCheck={false} className="studio-input font-mono text-xs" value={importsDraft} onChange={(e) => editImports(e.target.value)} />
          </div>
          <button type="button" className="studio-btn studio-btn-border" onClick={onClose}>
            {unsaved ? "Close without saving" : "Done"}
          </button>
        </div>
        {unsaved ? (
          <p role="alert" className="text-xs" style={{ color: "var(--studio-danger)" }}>
            Not saved yet: {bodyError ?? importError}
          </p>
        ) : (
          <p role="status" className="text-[11px] text-[var(--studio-muted)]">
            Saved. The studio only checks that brackets and strings are balanced; it cannot compile Dart. Press Preview to see real errors.
          </p>
        )}
      </div>
    </>
  );
}
