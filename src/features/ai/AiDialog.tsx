"use client";

import { AlertCircle, ArrowRight, Bot, Check, FileCode2, Layers3, Lightbulb, Loader2, Plug, Send, Sparkles, WandSparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { addScreen, insertNode } from "@/core/commands";
import { aiSpecToNodes, parseAiScreen, type AiScreenSpec } from "@/core/document";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { SimpleSelect } from "@/components/ui/select";

type Mode = "generate" | "explain";
type Status = { provider: string; model: string; hasKey: boolean; claudeCli?: boolean; codexCli?: boolean; opencodeCli?: boolean } | null;
type McpTool = { name: string; description?: string };

const PROMPTS: Record<Mode, string[]> = {
  generate: [
    "A profile screen with an avatar, name and a Save button",
    "A settings screen with two toggles and a simple card",
    "A checkout summary with items and a total",
  ],
  explain: ["What can this app do?", "Which state does the home screen use?", "What is missing before release?"],
};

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

/** Polished local-first AI assistant: local Ollama/agent CLIs or a configured API provider. */
export function AiDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const [mode, setMode] = useState<Mode>("generate");
  const [prompt, setPrompt] = useState(PROMPTS.generate[0]);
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

  const chooseMode = (next: Mode) => {
    setMode(next);
    setPrompt(PROMPTS[next][0]);
    setAnswer("");
    setSpec(null);
    setError(null);
  };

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

  const providerLabel = status ? `${status.provider} · ${status.model}` : "Detecting provider…";
  const cliReady = status ? [status.claudeCli && "Claude", status.codexCli && "Codex", status.opencodeCli && "OpenCode"].filter(Boolean).join(" · ") : "";

  return (
    <dialog ref={ref} aria-labelledby="ai-title" className="m-auto flex h-[min(760px,94vh)] w-[min(900px,96vw)] flex-col overflow-hidden rounded-2xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-0 text-[var(--studio-text)] shadow-2xl backdrop:bg-black/65" onClose={onClose}>
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-5 text-white" style={{ background: "linear-gradient(120deg,#4338CA 0%,#5B4AF7 55%,#8B5CF6 100%)" }}>
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/15 ring-1 ring-white/30"><Sparkles size={19} aria-hidden /></span>
          <div>
            <h2 id="ai-title" className="text-base font-semibold tracking-tight">AI assistant</h2>
            <p className="text-[11px] text-white/80">Generate a screen or understand your project</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-white/15 px-3 py-1 text-[10px] font-medium ring-1 ring-white/20">{providerLabel}</span>
          <button type="button" className="grid h-8 w-8 place-items-center rounded-lg bg-white/10 hover:bg-white/20" aria-label="Close AI assistant" onClick={onClose}><X size={15} aria-hidden /></button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[248px_1fr]">
        {/* Sidebar */}
        <aside className="grid content-start gap-3 overflow-y-auto border-r border-[var(--studio-border)] bg-[var(--studio-panel-2)] p-4">
          <span className="text-[10px] font-semibold uppercase tracking-widest text-[var(--studio-muted)]">Mode</span>
          <button type="button" aria-pressed={mode === "generate"} onClick={() => chooseMode("generate")} className={`rounded-xl border p-3 text-left transition-colors ${mode === "generate" ? "border-[#5B4AF7] bg-[#5B4AF7]/10" : "border-[var(--studio-border)] hover:bg-[var(--studio-accent-soft)]"}`}>
            <span className="flex items-center gap-2 text-xs font-semibold"><WandSparkles size={14} aria-hidden /> Generate a screen</span>
            <span className="mt-1 block text-[10px] leading-relaxed text-[var(--studio-muted)]">Turn a prompt into editable widgets.</span>
          </button>
          <button type="button" aria-pressed={mode === "explain"} onClick={() => chooseMode("explain")} className={`rounded-xl border p-3 text-left transition-colors ${mode === "explain" ? "border-[#5B4AF7] bg-[#5B4AF7]/10" : "border-[var(--studio-border)] hover:bg-[var(--studio-accent-soft)]"}`}>
            <span className="flex items-center gap-2 text-xs font-semibold"><Lightbulb size={14} aria-hidden /> Explain the project</span>
            <span className="mt-1 block text-[10px] leading-relaxed text-[var(--studio-muted)]">Review screens, state and flows.</span>
          </button>

          <div className="mt-2 rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-3">
            <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]"><Bot size={12} aria-hidden /> Provider</p>
            <p className="mt-2 truncate text-xs font-medium">{providerLabel}</p>
            <p className="mt-1 text-[10px] leading-relaxed text-[var(--studio-muted)]">{cliReady ? `Local CLIs ready: ${cliReady}` : "Ollama · OpenAI-compatible · Claude · Codex · OpenCode"}</p>
            <p className="mt-2 text-[10px] leading-relaxed text-[var(--studio-muted)]">Set <code>AI_PROVIDER</code> on the server. Keys stay outside your project.</p>
          </div>

          <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-3">
            <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]"><Plug size={12} aria-hidden /> MCP tools · {mcpTools.length}</p>
            {mcpConfigured ? (
              <div className="mt-2 grid gap-2">
                {mcpTools.length ? (
                  <SimpleSelect label="Tool" value={mcpTool} placeholder="Choose a tool…" options={mcpTools.map((t) => ({ value: t.name, label: t.name }))} onValueChange={setMcpTool} />
                ) : <p className="text-[10px] text-[var(--studio-muted)]">No tools reported by the server.</p>}
                <textarea aria-label="MCP tool arguments" rows={2} className="studio-input font-mono text-[10px]" value={mcpArgs} onChange={(e) => setMcpArgs(e.target.value)} />
                <button type="button" className="studio-btn studio-btn-border w-full justify-center text-[11px]" disabled={!mcpTool} onClick={() => void (async () => {
                  try {
                    const response = await fetch("/api/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: mcpTool, args: JSON.parse(mcpArgs) }) });
                    const data = (await response.json()) as { result?: unknown; error?: string };
                    setMcpResult(response.ok ? JSON.stringify(data.result, null, 2) : (data.error ?? "MCP call failed"));
                  } catch (err) {
                    setMcpResult(err instanceof Error ? err.message : "Invalid JSON arguments");
                  }
                })()}>Call tool</button>
                {mcpResult && <pre className="max-h-20 overflow-auto rounded bg-[var(--studio-bg)] p-2 font-mono text-[10px] text-[var(--studio-muted)]">{mcpResult}</pre>}
              </div>
            ) : (
              <p className="mt-2 text-[10px] leading-relaxed text-[var(--studio-muted)]">Set <code>MCP_COMMAND</code> on the server to connect tools.</p>
            )}
          </div>
        </aside>

        {/* Main */}
        <div className="grid min-h-0 grid-rows-[auto_auto_1fr_auto] gap-4 p-5">
          <label className="grid gap-2">
            <span className="flex items-baseline justify-between text-[11px] font-semibold">
              <span>Prompt</span>
              <span className="font-normal text-[var(--studio-muted)]">{prompt.length}/6000</span>
            </span>
            <textarea aria-label="AI prompt" rows={3} className="studio-input resize-none rounded-xl px-3 py-3 text-xs leading-relaxed" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Describe what you want…" />
          </label>

          <div className="flex flex-wrap gap-2">
            {PROMPTS[mode].map((example) => (
              <button key={example} type="button" onClick={() => setPrompt(example)} className="rounded-full border border-[var(--studio-border)] px-3 py-1 text-[10px] text-[var(--studio-muted)] hover:border-[#5B4AF7] hover:text-[var(--studio-text)]">{example}</button>
            ))}
          </div>

          <div className="min-h-0 overflow-y-auto rounded-xl border border-[var(--studio-border)] bg-[var(--studio-bg)] p-4">
            {busy ? (
              <div className="flex h-full items-center justify-center gap-2 text-xs text-[var(--studio-muted)]"><Loader2 size={15} className="animate-spin" aria-hidden /> Thinking…</div>
            ) : answer ? (
              <div className="space-y-3">
                <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]"><FileCode2 size={12} aria-hidden /> Response</p>
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">{answer}</pre>
                {spec && (
                  <div className="rounded-xl border border-[#5B4AF7]/40 bg-[#5B4AF7]/5 p-3">
                    <p className="text-xs font-semibold">Validated screen · {spec.name}</p>
                    <p className="mt-0.5 text-[10px] text-[var(--studio-muted)]">{spec.widgets.length} widgets · ready to insert</p>
                    <ul className="mt-2 grid grid-cols-2 gap-1 font-mono text-[10px] text-[var(--studio-muted)]">
                      {spec.widgets.map((w, i) => <li key={i} className="flex items-center gap-1"><Check size={10} aria-hidden /> {w.type} {w.text ?? w.label ?? w.labelText ?? ""}</li>)}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#5B4AF7]/10 text-[#5B4AF7]"><Sparkles size={20} aria-hidden /></span>
                <p className="text-xs font-medium">Ask anything about your studio project</p>
                <p className="max-w-sm text-[11px] leading-relaxed text-[var(--studio-muted)]">The project summary is sent as context. Generated screens are validated before they touch your document.</p>
              </div>
            )}
            {error && <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg bg-red-500/10 p-2 text-[11px] text-red-500"><AlertCircle size={13} aria-hidden /> {error}</p>}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-[var(--studio-border)] pt-3">
            <p className="flex items-center gap-1.5 text-[10px] text-[var(--studio-muted)]"><Layers3 size={11} aria-hidden /> {doc.screens.length} screens in this project</p>
            <div className="flex items-center gap-2">
              <button type="button" className="studio-btn studio-btn-border" onClick={onClose}>Close</button>
              {spec && <button type="button" className="studio-btn studio-btn-primary" aria-label="Add generated screen" onClick={apply}>Add screen <ArrowRight size={13} aria-hidden /></button>}
              <button type="button" className="studio-btn studio-btn-primary" aria-label="Send prompt to AI" disabled={busy || !prompt.trim()} onClick={() => void send()}>{busy ? "Working…" : "Send"} <Send size={13} aria-hidden /></button>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
