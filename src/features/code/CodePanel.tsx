"use client";

import { SimpleSelect } from "@/components/ui/select";
import dynamic from "next/dynamic";
import { AlertTriangle, Check, CircleAlert, Copy, Download, Info, Pencil, RotateCcw, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Monaco, OnMount } from "@monaco-editor/react";
import type { AnalysisDiagnostic } from "@/server/dart-analyzer";
import type { LspResult } from "@/server/dart-lsp";
import { locateNodeInProject } from "@/core/document";
import { setCodeOverride } from "@/core/commands";
import { selectActiveScreen, selectDoc, useEditorStore } from "@/features/editor/store";
import { basename, downloadTextFile } from "@/shared/download";
import { useDartExport } from "./useDartExport";
import type { ExportFile } from "@/core/codegen";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), { ssr: false });

function languageOf(path: string): string {
  if (path.endsWith(".dart")) return "dart";
  if (path.endsWith(".json")) return "json";
  if (path.endsWith(".md")) return "markdown";
  return "plaintext";
}

function CodeView({ path, content, files, readOnly = true, onContentChange }: { path: string; content: string; files: ExportFile[]; readOnly?: boolean; onContentChange?: (value: string) => void }) {
  const [failed, setFailed] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [markers, setMarkers] = useState<AnalysisDiagnostic[]>([]);
  const disposables = useRef<{ dispose(): void }[]>([]);
  useEffect(() => { filesRef.current = files; }, [files]);
  useEffect(() => () => { for (const d of disposables.current) d.dispose(); disposables.current = []; }, []);
  const monacoRef = useRef<Monaco | null>(null);
  const modelRef = useRef<ReturnType<ReturnType<Monaco["editor"]["getModel"]> | null> | null>(null);
  const filesRef = useRef(files);
  const applyMarkers = (monaco: Monaco, model: NonNullable<ReturnType<Monaco["editor"]["getModel"]>>, list: AnalysisDiagnostic[]) => {
    monaco.editor.setModelMarkers(model, "flutter-analyze", list.map((d) => ({
      message: d.message,
      severity: d.severity === "error" ? monaco.MarkerSeverity.Error : d.severity === "warning" ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Info,
      startLineNumber: d.line,
      startColumn: d.column,
      endLineNumber: d.line,
      endColumn: d.column + 1,
    })));
  };
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files: files.map((f) => ({ path: f.path, content: f.content })) }),
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : Promise.resolve(null)))
        .then((data: { diagnostics?: AnalysisDiagnostic[] } | null) => {
          if (data && Array.isArray(data.diagnostics)) setMarkers(data.diagnostics.filter((d) => d.path.endsWith(path)));
        })
        .catch(() => undefined);
    }, 800);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [files, path]);
  useEffect(() => {
    if (monacoRef.current && modelRef.current) applyMarkers(monacoRef.current, modelRef.current, markers);
  }, [markers]);
  const onMount: OnMount = (editor, monaco) => {
    setMounted(true);
    monacoRef.current = monaco;
    const model = editor.getModel();
    if (model) {
      modelRef.current = model;
      applyMarkers(monaco, model, markers);
        const askLsp = async (action: "completion" | "hover" | "signature" | "definition", position: { lineNumber: number; column: number }): Promise<LspResult> => {
          try {
            const response = await fetch("/api/lsp", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action, files: filesRef.current.map((f) => ({ path: f.path, content: f.content })), path, line: position.lineNumber - 1, character: position.column - 1 }),
            });
            return response.ok ? ((await response.json()) as LspResult) : {};
          } catch {
            return {};
          }
        };
        const kinds = [
          monaco.languages.CompletionItemKind.Text, monaco.languages.CompletionItemKind.Method, monaco.languages.CompletionItemKind.Function,
          monaco.languages.CompletionItemKind.Constructor, monaco.languages.CompletionItemKind.Field, monaco.languages.CompletionItemKind.Variable,
          monaco.languages.CompletionItemKind.Class, monaco.languages.CompletionItemKind.Interface, monaco.languages.CompletionItemKind.Module,
          monaco.languages.CompletionItemKind.Property, monaco.languages.CompletionItemKind.Unit, monaco.languages.CompletionItemKind.Value,
          monaco.languages.CompletionItemKind.Enum, monaco.languages.CompletionItemKind.Keyword, monaco.languages.CompletionItemKind.Snippet,
        ];
        type LspModel = NonNullable<ReturnType<Monaco["editor"]["getModel"]>>;
        type LspPos = Parameters<LspModel["getWordUntilPosition"]>[0];
        const completionProvider: Monaco["languages"]["CompletionItemProvider"] = {
          provideCompletionItems: async (m: LspModel, position: LspPos) => {
            if (m !== model) return null;
            const result = await askLsp("completion", position);
            const word = m.getWordUntilPosition(position);
            const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
            return { suggestions: (result.items ?? []).map((item) => ({
              label: item.label,
              detail: item.detail,
              insertText: item.insertText ?? item.label,
              kind: item.kind ? (kinds[Number(item.kind) - 1] ?? monaco.languages.CompletionItemKind.Text) : monaco.languages.CompletionItemKind.Text,
              range,
            })) };
          },
        };
        disposables.current.push(monaco.languages.registerCompletionItemProvider("dart", completionProvider));
        const hoverProvider: Monaco["languages"]["HoverProvider"] = {
          provideHover: async (m: LspModel, position: LspPos) => {
            if (m !== model) return null;
            const result = await askLsp("hover", position);
            return result.hover ? { contents: [{ value: result.hover }] } : null;
          },
        };
        disposables.current.push(monaco.languages.registerHoverProvider("dart", hoverProvider));
        const definitionProvider: Monaco["languages"]["DefinitionProvider"] = {
          provideDefinition: async (m: LspModel, position: LspPos) => {
            if (m !== model) return null;
            const result = await askLsp("definition", position);
            const at = result.locations?.find((loc) => loc.path === path || path.endsWith(loc.path));
            return at ? { uri: m.uri, range: { startLineNumber: at.line, endLineNumber: at.line, startColumn: at.character, endColumn: at.character + 1 } } : null;
          },
        };
        disposables.current.push(monaco.languages.registerDefinitionProvider("dart", definitionProvider));    }
  };
  // Monaco loads from a CDN; if it never arrives (offline), fall back to a plain read-only view.
  useEffect(() => {
    const t = setTimeout(() => !mounted && setFailed(true), 6000);
    return () => clearTimeout(t);
  }, [mounted]);

  if (failed) {
    return (
      <pre tabIndex={0} aria-label={`Generated code for ${path}`} className="h-full overflow-auto p-3 font-mono text-xs leading-5">
        {content}
      </pre>
    );
  }
  return (
    <MonacoEditor
      height="100%"
      language={languageOf(path)}
      theme="vs-dark"
      path={path}
      value={content}
      loading={<pre className="p-3 font-mono text-xs text-[var(--studio-muted)]">Loading editor…</pre>}
      onMount={onMount}
      onChange={(value) => onContentChange?.(value ?? "")}
      options={{ readOnly, minimap: { enabled: false }, fontSize: 12, scrollBeyondLastLine: false, automaticLayout: true, ariaLabel: `Generated code for ${path}` }}
    />
  );
}

const SEVERITY_ICON = { error: CircleAlert, warning: AlertTriangle, info: Info } as const;
const SEVERITY_COLOR = { error: "var(--studio-danger)", warning: "var(--studio-warn)", info: "var(--studio-muted)" } as const;

export function BottomPanel() {
  const doc = useEditorStore(selectDoc);
  const screen = useEditorStore(selectActiveScreen);
  const tab = useEditorStore((s) => s.bottomTab);
  const openBottom = useEditorStore((s) => s.openBottom);
  const setBottomOpen = useEditorStore((s) => s.setBottomOpen);
  const select = useEditorStore((s) => s.select);
  const setActiveScreen = useEditorStore((s) => s.setActiveScreen);
  const notify = useEditorStore((s) => s.notify);

  const result = useDartExport(doc);
  const [fileIndex, setFileIndex] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const run = useEditorStore((s) => s.run);

  const screenIndex = doc.screens.findIndex((s) => s.id === screen.id);
  const files = result.files;
  const index = Math.min(fileIndex ?? Math.max(0, screenIndex), files.length - 1);
  const file = files[index];
  const errors = result.allDiagnostics.filter((d) => d.severity === "error").length;
  const warnings = result.allDiagnostics.filter((d) => d.severity === "warning").length;

  // Follow the active screen unless the user picked a file manually.
  const [seenScreenId, setSeenScreenId] = useState(screen.id);
  if (seenScreenId !== screen.id) {
    setSeenScreenId(screen.id);
    setFileIndex(null);
  }

  const options = useMemo(() => files.map((f, i) => ({ f, i })), [files]);

  return (
    <div className="flex h-full flex-col bg-[var(--studio-panel)]">
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-[var(--studio-border)] px-2">
        <div role="tablist" aria-label="Bottom panel" className="flex gap-1">
          <button role="tab" type="button" aria-selected={tab === "code"} className="studio-btn" onClick={() => openBottom("code")}>
            Dart code
          </button>
          <button role="tab" type="button" aria-selected={tab === "diagnostics"} className="studio-btn" onClick={() => openBottom("diagnostics")}>
            Diagnostics
            {(errors > 0 || warnings > 0) && (
              <span className="rounded-full px-1.5 text-[10px] font-semibold" style={{ background: errors ? "var(--studio-danger)" : "var(--studio-warn)", color: "#14090a" }}>
                {errors + warnings}
              </span>
            )}
          </button>
        </div>
        <div className="ml-auto flex items-center gap-1">
          {tab === "code" && file && (
            <>
              <SimpleSelect
                label="Generated file"
                className="h-7 w-auto min-w-[160px] max-w-[260px]"
                value={String(index)}
                options={options.map(({ f, i }) => ({ value: String(i), label: f.path }))}
                onValueChange={(v) => setFileIndex(Number(v))}
              />
              <button
                type="button"
                className="studio-btn studio-btn-border"
                onClick={() => {
                  navigator.clipboard
                    .writeText(file.content)
                    .then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    })
                    .catch(() => notify("error", "Clipboard is not available in this browser context."));
                }}
              >
                {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />} {copied ? "Copied" : "Copy"}
              </button>
              <button type="button" className="studio-btn studio-btn-border" onClick={() => downloadTextFile(basename(file.path), file.content)}>
                <Download size={13} aria-hidden /> File
              </button>
              <button
                type="button"
                className="studio-btn studio-btn-border"
                onClick={() => files.forEach((f, i) => setTimeout(() => downloadTextFile(basename(f.path), f.content), i * 150))}
                title="Downloads every generated file (the lib/ folder structure is described in README.md)"
              >
                <Download size={13} aria-hidden /> All
              </button>
              {!editing ? (
                <button type="button" className="studio-btn studio-btn-border" onClick={() => { setEditing(true); setDraft(file.content); }} title="Edit this file — your changes override the generated code">
                  <Pencil size={13} aria-hidden /> Edit
                </button>
              ) : (
                <>
                  <button type="button" className="studio-btn studio-btn-primary" onClick={() => { if (draft !== null && file) { const r = run((d) => setCodeOverride(d, file.path, draft)); if (r.ok) notify("info", "Override saved."); } setEditing(false); setDraft(null); }}>
                    <Check size={13} aria-hidden /> Save
                  </button>
                  <button type="button" className="studio-btn studio-btn-border" onClick={() => { if (file) run((d) => setCodeOverride(d, file.path, null)); setEditing(false); setDraft(null); }} title="Remove the override and go back to the generated code">
                    <RotateCcw size={13} aria-hidden /> Reset
                  </button>
                  <button type="button" className="studio-btn studio-btn-border" onClick={() => { setEditing(false); setDraft(null); }}>
                    Cancel
                  </button>
                </>
              )}
            </>
          )}
          <button type="button" className="studio-btn studio-icon-btn" aria-label="Close bottom panel" onClick={() => setBottomOpen(false)}>
            <X size={14} aria-hidden />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1" role="tabpanel">
        {tab === "code" ? (
          file ? <CodeView path={file.path} content={editing && draft !== null ? draft : file.content} files={files} readOnly={!editing} onContentChange={(value) => setDraft(value)} /> : null
        ) : result.allDiagnostics.length === 0 ? (
          <p className="p-4 text-xs text-[var(--studio-muted)]">No problems found. Layout and code generation are clean.</p>
        ) : (
          <ul className="h-full overflow-y-auto py-1" aria-label="Diagnostics">
            {result.allDiagnostics.map((d, i) => {
              const Icon = SEVERITY_ICON[d.severity];
              const loc = d.nodeId ? locateNodeInProject(doc, d.nodeId) : null;
              return (
                <li key={`${d.code}-${d.nodeId ?? ""}-${i}`}>
                  <button
                    type="button"
                    disabled={!loc}
                    className="flex w-full items-start gap-2 px-3 py-1.5 text-left text-xs hover:bg-[var(--studio-panel-2)] disabled:cursor-default"
                    onClick={() => {
                      if (d.screenId) setActiveScreen(d.screenId);
                      if (d.nodeId) select(d.nodeId);
                    }}
                  >
                    <Icon size={14} className="mt-0.5 shrink-0" style={{ color: SEVERITY_COLOR[d.severity] }} aria-label={d.severity} />
                    <span className="flex-1">
                      {d.message}
                      <span className="ml-2 text-[var(--studio-muted)]">{d.code}</span>
                    </span>
                    {loc && <span className="shrink-0 text-[var(--studio-accent)]">{loc.node.type === "Unsupported" ? loc.node.originalType : loc.node.type}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
