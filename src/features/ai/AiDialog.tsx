"use client";

import { Sparkles, WandSparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { addScreen, insertNode } from "@/core/commands";
import { aiSpecToNodes, parseAiScreen, type AiScreenSpec } from "@/core/document";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { SimpleSelect } from "@/components/ui/select";

type Mode = "generate" | "explain";
type Status = { provider: string; model: string; hasKey: boolean; claudeCli?: boolean; codexCli?: boolean; opencodeCli?: boolean } | null;
type McpTool = { name: string; description?: string };

function projectContext(doc: ReturnType<typeof selectDoc>): string {
  const screens = doc.screens.map((s) => {
    type TreeNode = { children: TreeNode[] };
    const count = (node: TreeNode): number => node.children.length + node.children.reduce((n, child) => n + count(child), 0);
    return `${s.name} (${count(s.root as unknown as { children: never[] } as never)} widgets${s.scaffold?.onLoad ? ", has On load flow" : ""})`;
  });
  return [
    `Project: ${doc.name}`,
    `Screens: ${screens.join("; ")}`,
    `Variables: ${(doc.state?.variables ?? []).map((v) => `${v.name}:${v.type}`).join(", ")}`,
    `Functions: ${(doc.functions ?? []).map((f) => f.name).join(", ")}`,
    `Components: ${doc.components.map((c) => c.name).join(", ")}`,
    `Connections: ${(doc.connections ?? []).map((c) => `${c.name}(${c.endpoints.length} endpoints)`).join(", ")}`,
  ].join("\n");
}

/** Local-first AI assistant: Ollama on localhost by default, or a configured OpenAI-compatible endpoint. */
export function AiDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const [mode, setMode] = useState<Mode>("generate");
  const [prompt, setPrompt] = useState("A dashboard with a welcome title and a button to add an item");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [spec, setSpec] = useState<AiScreenSpec | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [mcpTools, setMcpTools] = useState<McpTool[]>([]);
  const [mcpConfigured, setMcpConfigured] = useState(false);
  const [mcpTool, setMcpTool] = useState("");
  const [mcpArgs, setMcpArgs] = useState("{}");
  const [mcpResult, setMcpResult] = useState("");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    void fetch("/api/ai").then((r) => (r.ok ? r.json() : null)).then((s: Status) => s && setStatus(s)).catch(() => undefined);
    void fetch("/api/mcp").then((r) => (r.ok ? r.json() : null)).then((s: { configured?: boolean; tools?: McpTool[] } | null) => {
      if (!s) return;
      setMcpConfigured(Boolean(s.configured));
      setMcpTools(s.tools ?? []);
      if (s.tools?.length && !mcpTool) setMcpTool(s.tools[0].name);
    }).catch(() => undefined);
  }, [open, mcpTool]);
  if (!open) return null;

  const send = async () => {
    setBusy(true);
    setError(null);
    setAnswer("");
    setSpec(null);
    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, mode, context: projectContext(doc) }),
      });
      const data = (await response.json()) as { text?: string; error?: string };
      if (!response.ok) throw new Error(data.error ?? "AI request failed");
      const text = data.text ?? "";
      setAnswer(text);
      if (mode === "generate") {
        const parsed = parseAiScreen(text);
        if (!parsed.ok) setError(parsed.error);
        else setSpec(parsed.spec);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI request failed");
    } finally {
      setBusy(false);
    }
  };

  const apply = () => {
    if (!spec) return;
    const nodes = aiSpecToNodes(spec, doc.state?.variables ?? []);
    const result = run((d) => {
      const created = addScreen(d, { name: spec.name });
      if (!created.ok || !created.doc) return created;
      let next = created.doc;
      const screenId = next.screens[next.screens.length - 1].id;
      for (const node of nodes) {
        const inserted = insertNode(next, { parentId: screenId, node });
        if (!inserted.ok || !inserted.doc) return inserted;
        next = inserted.doc;
      }
      return { ok: true as const, doc: next, meta: { label: `AI screen ${spec.name}` } };
    });
    if (result.ok) onClose();
    else setError(result.error.message);
  };

  return (
    <dialog ref={ref} aria-labelledby="ai-title" className="m-auto flex h-[min(720px,92vh)] w-[min(820px,94vw)] flex-col rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-0 text-[var(--studio-text)] backdrop:bg-black/60" onClose={onClose}>
      <div className="flex items-center justify-between border-b border-[var(--studio-border)] px-5 py-3">
        <div>
          <h2 id="ai-title" className="flex items-center gap-2 text-sm font-semibold"><Sparkles size={14} aria-hidden /> AI assistant</h2>
          <p className="text-[11px] text-[var(--studio-muted)]">{status ? `${status.provider} · ${status.model}${status.hasKey ? " · API key set" : ""} · Claude Code ${status.claudeCli ? "ready" : "absent"} · Codex ${status.codexCli ? "ready" : "absent"} · OpenCode ${status.opencodeCli ? "ready" : "absent"}` : "Checking the AI provider…"}</p>
        </div>
        <button type="button" className="studio-btn studio-icon-btn" aria-label="Close AI assistant" onClick={onClose}><X size={15} aria-hidden /></button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[220px_1fr]">
        <aside className="grid content-start gap-2 border-r border-[var(--studio-border)] p-4">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">Mode</span>
          <button type="button" className={`studio-btn w-full justify-start ${mode === "generate" ? "studio-btn-primary" : "studio-btn-border"}`} aria-pressed={mode === "generate"} onClick={() => setMode("generate")}><WandSparkles size={13} aria-hidden /> Generate a screen</button>
          <button type="button" className={`studio-btn w-full justify-start ${mode === "explain" ? "studio-btn-primary" : "studio-btn-border"}`} aria-pressed={mode === "explain"} onClick={() => setMode("explain")}><Sparkles size={13} aria-hidden /> Explain the project</button>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--studio-muted)]">
            Local by default: run Ollama and pull <code>llama3.2</code>. Local agent CLIs work too: <code>AI_PROVIDER=opencode-cli</code> (model <code>opencode/hy4-flash-free</code>), <code>claude-cli</code> or <code>codex-cli</code>. For a remote model set <code>AI_BASE_URL</code>, <code>AI_MODEL</code> and optionally <code>AI_API_KEY</code> on the server.
          </p>
          <p className="text-[10px] text-[var(--studio-muted)]">The project summary is sent as context. No keys are stored in the project.</p>
          <div className="mt-3 grid gap-1 border-t border-[var(--studio-border)] pt-3">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">MCP tools · {mcpTools.length}</span>
            {mcpConfigured ? (
              <>
                <SimpleSelect label="MCP tool" value={mcpTool} placeholder="Choose a tool…" options={mcpTools.map((t) => ({ value: t.name, label: t.name }))} onValueChange={setMcpTool} />
                <textarea aria-label="MCP tool arguments" rows={2} className="studio-input font-mono text-[10px]" value={mcpArgs} onChange={(e) => setMcpArgs(e.target.value)} />
                <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[11px]" disabled={!mcpTool} onClick={() => void (async () => {
                  try {
                    const response = await fetch("/api/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: mcpTool, args: JSON.parse(mcpArgs) }) });
                    const data = (await response.json()) as { result?: unknown; error?: string };
                    setMcpResult(response.ok ? JSON.stringify(data.result, null, 2) : (data.error ?? "MCP call failed"));
                  } catch (err) {
                    setMcpResult(err instanceof Error ? err.message : "Invalid JSON arguments");
                  }
                })()}>Call tool</button>
                {mcpResult && <pre className="max-h-24 overflow-auto rounded bg-[var(--studio-bg)] p-2 font-mono text-[10px] text-[var(--studio-muted)]">{mcpResult}</pre>}
              </>
            ) : (
              <p className="text-[10px] leading-relaxed text-[var(--studio-muted)]">Set <code>MCP_COMMAND</code> and optionally <code>MCP_ARGS</code> on the server to connect an MCP server.</p>
            )}
          </div>
        </aside>
        <div className="grid min-h-0 grid-rows-[auto_1fr_auto] gap-3 p-4">
          <label className="grid gap-1 text-xs">
            Prompt
            <textarea aria-label="AI prompt" rows={3} className="studio-input resize-none font-mono text-xs" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          </label>
          <div className="min-h-0 overflow-y-auto rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel-2)] p-3 text-xs leading-relaxed">
            {busy ? <p className="text-[var(--studio-muted)]">Thinking…</p> : answer ? <pre className="whitespace-pre-wrap font-sans">{answer}</pre> : <p className="text-[var(--studio-muted)]">The answer will appear here.</p>}
            {spec && (
              <div className="mt-3 rounded border border-[var(--studio-border)] bg-[var(--studio-panel)] p-2">
                <p className="font-semibold">Validated screen: {spec.name} · {spec.widgets.length} widgets</p>
                <ul className="mt-1 font-mono text-[10px] text-[var(--studio-muted)]">{spec.widgets.map((w, i) => <li key={i}>{w.type} {w.text ?? w.label ?? w.labelText ?? ""}</li>)}</ul>
              </div>
            )}
            {error && <p role="alert" className="mt-2 text-[var(--studio-danger,#dc2626)]">{error}</p>}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="studio-btn studio-btn-border" onClick={onClose}>Close</button>
            {spec && <button type="button" className="studio-btn studio-btn-primary" aria-label="Add generated screen" onClick={apply}><PlusIcon /> Add screen</button>}
            <button type="button" className="studio-btn studio-btn-primary" aria-label="Send prompt to AI" disabled={busy || !prompt.trim()} onClick={() => void send()}>Send</button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

function PlusIcon() {
  return <span aria-hidden className="text-sm leading-none">+</span>;
}
