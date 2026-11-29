"use client";

import dynamic from "next/dynamic";
import type { Monaco } from "@monaco-editor/react";
import { Plus, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { addFunction, updateFunction } from "@/core/commands";
import { SimpleSelect } from "@/components/ui/select";
import {
  FUNCTION_IMPORT_LIMIT,
  FUNCTION_PARAM_LIMIT,
  FUNCTION_VALUE_TYPES,
  functionBodyError,
  functionImportError,
  functionParamsError,
  functionsOf,
  type FunctionDefinition,
  type FunctionParam,
  type FunctionValueType,
} from "@/core/document";
import { dartMarkers, dartSuggestions, projectSuggestions, type DartSuggestion } from "@/features/code/dart-intellisense";
import { draftLspFiles, type DraftLspContext } from "@/features/code/draft-lsp";
import type { LspResult } from "@/server/dart-lsp";
import { selectDoc, useEditorStore, type EditorState } from "@/features/editor/store";
import { variablesOf } from "@/core/document";
import { useFunctionSignature } from "./useFunctionSignature";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), { ssr: false });

/** Dart body editor: Monaco with prop-aware completion and inline structural markers when it loads (CDN), a plain textarea otherwise. */
export function BodyEditor({ value, onChange, label, suggestions, lspContext }: { value: string; onChange: (v: string) => void; label: string; suggestions?: readonly DartSuggestion[]; lspContext?: DraftLspContext }) {
  const [failed, setFailed] = useState(false);
  const [mounted, setMounted] = useState(false);
  const latestSuggestions = useRef<readonly DartSuggestion[] | undefined>(suggestions);
  const latestDraft = useRef(value);
  const latestContext = useRef(lspContext);
  const cache = useRef(new Map<string, Promise<LspResult>>());
  const disposables = useRef<{ dispose(): void }[]>([]);
  useEffect(() => {
    latestSuggestions.current = suggestions;
    latestDraft.current = value;
    latestContext.current = lspContext;
  }, [suggestions, value, lspContext]);
  useEffect(() => {
    const t = setTimeout(() => !mounted && setFailed(true), 6000);
    return () => clearTimeout(t);
  }, [mounted]);
  useEffect(() => () => {
    for (const d of disposables.current) d.dispose();
    disposables.current = [];
  }, []);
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
      onMount={(editor, monaco) => {
        setMounted(true);
        const model = editor.getModel();
        if (!model) return;
        const refreshMarkers = () => {
          monaco.editor.setModelMarkers(model, "studio-dart", dartMarkers(model.getValue()).map((m) => ({
            message: m.message,
            severity: m.severity === "error" ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
            startLineNumber: m.line,
            startColumn: m.column,
            endLineNumber: m.endLine,
            endColumn: m.endColumn,
          })));
        };
        refreshMarkers();
        disposables.current.push(model.onDidChangeContent(refreshMarkers));
        const kinds = {
          variable: monaco.languages.CompletionItemKind.Variable,
          function: monaco.languages.CompletionItemKind.Function,
          field: monaco.languages.CompletionItemKind.Field,
          keyword: monaco.languages.CompletionItemKind.Keyword,
          snippet: monaco.languages.CompletionItemKind.Snippet,
        } as const;
        // Scope the provider to this editor's own model: another body editor has different props.
        type DartModel = NonNullable<ReturnType<typeof editor.getModel>>;
        type DartPos = Parameters<DartModel["getWordUntilPosition"]>[0];
        const provider = {
          provideCompletionItems: (m: DartModel, position: DartPos) => {
            if (m !== model) return null;
            const word = m.getWordUntilPosition(position);
            const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
            return {
              suggestions: dartSuggestions(latestSuggestions.current ?? []).map((s) => ({
                label: s.label,
                insertText: s.insertText ?? s.label,
                detail: s.detail,
                documentation: s.documentation,
                kind: kinds[s.kind],
                insertTextRules: s.kind === "snippet" ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
                range,
              })),
            };
          },
        };
        disposables.current.push(monaco.languages.registerCompletionItemProvider("dart", provider));

        type DraftModel = NonNullable<ReturnType<typeof editor.getModel>>;
        type DraftPos = Parameters<DraftModel["getWordUntilPosition"]>[0];
        const ask = (action: "completion" | "hover" | "definition", position: DraftPos): Promise<LspResult> => {
          const virtual = draftLspFiles(latestDraft.current, latestContext.current);
          const payload = {
            action,
            files: virtual.files,
            path: virtual.path,
            line: position.lineNumber - 1 + virtual.lineOffset,
            character: position.column - 1,
          };
          const key = JSON.stringify(payload);
          let pending = cache.current.get(key);
          if (!pending) {
            pending = fetch("/api/lsp", { method: "POST", headers: { "Content-Type": "application/json" }, body: key })
              .then((res) => (res.ok ? (res.json() as Promise<LspResult>) : Promise.resolve({})))
              .catch(() => ({}));
            cache.current.set(key, pending);
            if (cache.current.size > 60) cache.current.delete(cache.current.keys().next().value as string);
          }
          return pending;
        };
        const lspKinds = [
          monaco.languages.CompletionItemKind.Text, monaco.languages.CompletionItemKind.Method, monaco.languages.CompletionItemKind.Function,
          monaco.languages.CompletionItemKind.Constructor, monaco.languages.CompletionItemKind.Field, monaco.languages.CompletionItemKind.Variable,
          monaco.languages.CompletionItemKind.Class, monaco.languages.CompletionItemKind.Interface, monaco.languages.CompletionItemKind.Module,
          monaco.languages.CompletionItemKind.Property, monaco.languages.CompletionItemKind.Unit, monaco.languages.CompletionItemKind.Value,
          monaco.languages.CompletionItemKind.Enum, monaco.languages.CompletionItemKind.Keyword, monaco.languages.CompletionItemKind.Snippet,
        ];
        const lspCompletion: Monaco["languages"]["CompletionItemProvider"] = {
          provideCompletionItems: async (m: DraftModel, position: DraftPos) => {
            if (m !== model) return null;
            const result = await ask("completion", position);
            const word = m.getWordUntilPosition(position);
            const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
            return { suggestions: (result.items ?? []).map((item) => ({ label: item.label, detail: item.detail, insertText: item.insertText ?? item.label, kind: item.kind ? (lspKinds[Number(item.kind) - 1] ?? monaco.languages.CompletionItemKind.Text) : monaco.languages.CompletionItemKind.Text, range })) };
          },
        };
        disposables.current.push(monaco.languages.registerCompletionItemProvider("dart", lspCompletion));
        const lspHover: Monaco["languages"]["HoverProvider"] = {
          provideHover: async (m: DraftModel, position: DraftPos) => {
            if (m !== model) return null;
            const result = await ask("hover", position);
            return result.hover ? { contents: [{ value: result.hover }] } : null;
          },
        };
        disposables.current.push(monaco.languages.registerHoverProvider("dart", lspHover));
      }}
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
          {def ? <Body key={def.id} def={def} run={run} onClose={onClose} /> : <Missing name={name} run={run} />}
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

function Body({ def, run, onClose }: { def: FunctionDefinition; run: EditorState["run"]; onClose: () => void }) {
  const { id, body } = def;
  const doc = useEditorStore(selectDoc);
  const suggestions = useMemo<DartSuggestion[]>(() => [
    ...(def.params ?? []).map((p) => ({ label: p.name, detail: `parameter · ${p.type}${p.nullable ? "?" : ""}`, kind: "field" as const })),
    ...projectSuggestions(doc),
  ], [def, doc]);
  const imports = def.imports ?? [];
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
      <SignatureEditor def={def} run={run} />
      <div className="min-h-0 flex-1 border-b border-[var(--studio-border)]">
        <BodyEditor
          value={draft}
          onChange={editBody}
          label="Function body (Dart)"
          suggestions={suggestions}
          lspContext={{
            props: (def.params ?? []).map((p) => ({ name: p.name, type: p.type })),
            variables: variablesOf(doc).filter((v) => v.type !== "json").map((v) => ({ name: v.name, type: v.type })),
          }}
        />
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

const TYPE_OPTIONS = FUNCTION_VALUE_TYPES.map((t) => ({ value: t, label: t }));
const RETURN_OPTIONS = [{ value: "", label: "Inferred" }, { value: "void", label: "void" }, ...TYPE_OPTIONS];

/**
 * Declared parameters, return type and description. Without a declaration the signature is inferred from the call sites
 * (the line above the editor shows the result); declaring it fixes the signature and checks every call against it.
 */
function SignatureEditor({ def, run }: { def: FunctionDefinition; run: EditorState["run"] }) {
  const params = def.params;
  const [error, setError] = useState<string | null>(null);
  const save = (patch: Parameters<typeof updateFunction>[2]) => {
    const result = run((d) => updateFunction(d, def.id, patch));
    setError(result.ok ? null : result.error.message);
  };
  const setParams = (next: FunctionParam[]) => save({ params: next });
  const nextName = () => {
    const taken = new Set((params ?? []).map((p) => p.name));
    for (let i = 1; ; i += 1) if (!taken.has(`arg${i}`)) return `arg${i}`;
  };
  return (
    <details className="border-b border-[var(--studio-border)] px-4 py-2 text-xs" open={params !== undefined || def.returns !== undefined || undefined}>
      <summary className="cursor-pointer select-none text-[var(--studio-muted)]">Signature and description{params ? ` · ${params.length} parameter${params.length === 1 ? "" : "s"}` : " · inferred"}</summary>
      <div className="mt-2 grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {params === undefined ? (
            <button type="button" className="studio-btn studio-btn-border" aria-label="Declare parameters" onClick={() => setParams([])}>
              Declare parameters
            </button>
          ) : (
            <button type="button" className="studio-btn studio-btn-border" aria-label="Infer parameters from calls" onClick={() => save({ params: null, returns: null })}>
              Infer from calls
            </button>
          )}
          {params !== undefined && (
            <>
              <div className="w-32">
                <SimpleSelect label="Return type" value={def.returns ?? ""} options={RETURN_OPTIONS} onValueChange={(v) => save({ returns: v === "" ? null : (v as FunctionValueType | "void"), ...(v === "" ? { returnsNullable: null } : {}) })} />
              </div>
              {def.returns !== undefined && def.returns !== "void" && (
                <label className="flex items-center gap-1 text-xs">
                  <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label="Nullable return" checked={def.returnsNullable === true} onChange={(e) => save({ returnsNullable: e.target.checked })} />
                  can return null
                </label>
              )}
            </>
          )}
        </div>
        {params?.map((p, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <ParamName value={p.name} label={`Parameter ${i + 1} name`} onCommit={(name) => setParams(params.map((q, j) => (j === i ? { ...q, name } : q)))} />
            <div className="w-28 shrink-0">
              <SimpleSelect label={`Parameter ${i + 1} type`} value={p.type} options={TYPE_OPTIONS} onValueChange={(type) => setParams(params.map((q, j) => (j === i ? { ...q, type: type as FunctionValueType } : q)))} />
            </div>
            <label className="flex shrink-0 items-center gap-1 text-[11px] text-[var(--studio-muted)]">
              <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--studio-accent)]" aria-label={`Parameter ${i + 1} nullable`} checked={p.nullable === true} onChange={(e) => setParams(params.map((q, j) => (j === i ? { ...q, nullable: e.target.checked ? true : undefined } : q)))} />
              null?
            </label>
            <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0" aria-label={`Remove parameter ${i + 1}`} onClick={() => setParams(params.filter((_, j) => j !== i))}>
              <Trash2 size={12} aria-hidden />
            </button>
          </div>
        ))}
        {params !== undefined && params.length < FUNCTION_PARAM_LIMIT && (
          <button type="button" className="studio-btn studio-btn-border justify-self-start" aria-label="Add parameter" onClick={() => setParams([...params, { name: nextName(), type: "string" }])}>
            <Plus size={12} aria-hidden /> Add parameter
          </button>
        )}
        <label className="grid gap-1">
          <span className="text-[var(--studio-muted)]">Description (exported as a doc comment)</span>
          <textarea rows={2} className="studio-input text-xs" value={def.doc ?? ""} onChange={(e) => save({ doc: e.target.value })} />
        </label>
        {error && (
          <p role="alert" style={{ color: "var(--studio-danger)" }}>
            {error}
          </p>
        )}
      </div>
    </details>
  );
}

/** Commits on blur/Enter: a half-typed name is not a valid identifier yet. */
function ParamName({ value, label, onCommit }: { value: string; label: string; onCommit: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const finish = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return (
    <input
      className="studio-input min-w-0 flex-1 font-mono"
      aria-label={label}
      aria-invalid={draft !== null && functionParamsError([{ name: draft, type: "string" }]) !== null ? true : undefined}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}
