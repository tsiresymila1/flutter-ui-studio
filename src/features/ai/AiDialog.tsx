"use client";

import { AlertCircle, ArrowRight, Check, Loader2, Send, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { addScreen, insertNode } from "@/core/commands";
import { aiSpecToNodes, parseAiFlow, parseAiScreen, type AiScreenSpec } from "@/core/document";
import { stepsToFlow } from "@/core/document/flow-model";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { setNodeProp, setScaffoldPart } from "@/core/commands";

type Mode = "generate" | "explain" | "flow";
type Status = { provider: string; model: string } | null;
type Message = { id: number; role: "user" | "assistant"; text: string; spec?: AiScreenSpec | null; error?: boolean };
type TreeNode = { children: TreeNode[] };

const SUGGESTIONS: Record<Mode, string[]> = {
  flow: ["When the user taps, show a success message", "Load data then navigate home", "Ask permission then pick an image"],
  generate: ["A profile screen with an avatar and a Save button", "A settings screen with two toggles", "A checkout summary with items and a total"],
  explain: ["What does this app do?", "Which state does the home screen use?", "What is missing before release?"],
};

function projectContext(doc: ReturnType<typeof selectDoc>): string {
  const count = (node: TreeNode): number => node.children.length + node.children.reduce((n, child) => n + count(child), 0);
  return [
    `Project: ${doc.name}`,
    `Screens: ${doc.screens.map((s) => `${s.name} (${count(s.root as unknown as TreeNode)} widgets)`).join("; ")}`,
    `Variables: ${(doc.state?.variables ?? []).map((v) => `${v.name}:${v.type}`).join(", ")}`,
    `Functions: ${(doc.functions ?? []).map((f) => f.name).join(", ")}`,
    `Components: ${doc.components.map((c) => c.name).join(", ")}`,
    `Connections: ${(doc.connections ?? []).map((c) => c.name).join(", ")}`,
  ].join("\n");
}

/** A simple ChatGPT-like chat for the studio: one thread, one input, generated screens as answer cards. */
export function AiDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const [mode, setMode] = useState<Mode>("generate");
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [flow, setFlow] = useState<ReturnType<typeof stepsToFlow> | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    void fetch("/api/ai").then((r) => (r.ok ? r.json() : null)).then((s: Status) => s && setStatus(s)).catch(() => undefined);
  }, [open]);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  const push = (message: Omit<Message, "id">) => setMessages((all) => [...all, { ...message, id: nextId.current++ }]);

  const send = async () => {
    const text = prompt.trim();
    if (!text || busy) return;
    setPrompt("");
    push({ role: "user", text });
    setBusy(true);
    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: text, mode, context: projectContext(doc) }),
      });
      const data = (await response.json()) as { text?: string; error?: string };
      if (!response.ok) throw new Error(data.error ?? "AI request failed");
      const answer = data.text ?? "";
      if (mode === "generate") {
        const parsed = parseAiScreen(answer);
        push(parsed.ok ? { role: "assistant", text: `Created a screen spec: **${parsed.spec.name}**`, spec: parsed.spec } : { role: "assistant", text: parsed.error, error: true });
      } else if (mode === "flow") {
        const parsed = parseAiFlow(answer);
        if (parsed.ok) {
          setFlow(stepsToFlow(parsed.steps));
          push({ role: "assistant", text: `Generated a flow with ${parsed.steps.length} steps.` });
        } else {
          push({ role: "assistant", text: parsed.error, error: true });
        }
      } else {
        push({ role: "assistant", text: answer });
      }
    } catch (err) {
      push({ role: "assistant", text: err instanceof Error ? err.message : "AI request failed", error: true });
    } finally {
      setBusy(false);
    }
  };

  const applyFlow = () => {
    if (!flow) return;
    const selected = useEditorStore.getState().selectedNodeId;
    const screenId = useEditorStore.getState().activeScreenId;
    const result = run((d) => selected
      ? setNodeProp(d, selected, "onPressed", flow)
      : setScaffoldPart(d, screenId, "onLoad", flow));
    if (result.ok) onClose();
    else push({ role: "assistant", text: result.error.message, error: true });
  };

  const apply = (spec: AiScreenSpec) => {
    const nodes = aiSpecToNodes(spec, doc.state?.variables ?? []);
    const result = run((d) => {
      const created = addScreen(d, { name: spec.name });
      if (!created.ok || !created.doc) return created;
      let next = created.doc;
      const screenId = next.screens[next.screens.length - 1].root.id;
      for (const node of nodes) {
        const inserted = insertNode(next, { parentId: screenId, node });
        if (!inserted.ok || !inserted.doc) return inserted;
        next = inserted.doc;
      }
      return { ok: true as const, doc: next, meta: { label: `AI screen ${spec.name}` } };
    });
    if (result.ok) onClose();
    else push({ role: "assistant", text: result.error.message, error: true });
  };

  return (
    <dialog ref={ref} aria-labelledby="ai-title" className="m-auto flex h-[min(760px,94vh)] w-[min(720px,96vw)] flex-col overflow-hidden rounded-2xl border border-[var(--studio-border)] bg-[#141519] p-0 text-[#e8e9ee] shadow-2xl backdrop:bg-black/70" onClose={onClose}>
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#5B4AF7] text-white"><Sparkles size={17} aria-hidden /></span>
          <div>
            <h2 id="ai-title" className="text-sm font-semibold">AI assistant</h2>
            <p className="text-[11px] text-white/45">{status ? `${status.provider} · ${status.model}` : "Detecting provider…"}</p>
          </div>
        </div>
        <button type="button" className="grid h-8 w-8 place-items-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white" aria-label="Close AI assistant" onClick={onClose}><X size={15} aria-hidden /></button>
      </div>

      <div className="flex items-center gap-2 border-b border-white/5 px-5 py-2">
        {(["generate", "explain"] as Mode[]).map((item) => (
          <button key={item} type="button" aria-pressed={mode === item} onClick={() => { setMode(item); setFlow(null); }} className={`rounded-full px-3 py-1 text-[11px] transition-colors ${mode === item ? "bg-[#5B4AF7] text-white" : "bg-white/5 text-white/60 hover:bg-white/10"}`}>
            {item === "generate" ? "Generate a screen" : "Explain the project"}
          </button>
        ))}
        <span className="ml-auto text-[10px] text-white/35">Project context is included</span>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#5B4AF7]/15 text-[#8B7BFF]"><Sparkles size={24} aria-hidden /></span>
            <div>
              <p className="text-base font-semibold">What can I help you build?</p>
              <p className="mt-1 text-xs text-white/45">Ask about your project, or describe a screen to generate.</p>
            </div>
            <div className="flex max-w-lg flex-wrap justify-center gap-2">
              {SUGGESTIONS[mode].map((s) => (
                <button key={s} type="button" onClick={() => setPrompt(s)} className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] text-white/65 hover:border-[#5B4AF7]/60 hover:text-white">{s}</button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto grid max-w-2xl gap-4">
            {messages.map((message) => (
              <div key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[86%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${message.role === "user" ? "rounded-br-sm bg-[#5B4AF7] text-white" : message.error ? "rounded-bl-sm border border-red-500/30 bg-red-500/10 text-red-200" : "rounded-bl-sm border border-white/10 bg-white/5 text-[#e8e9ee]"}`}>
                  <p className="whitespace-pre-wrap">{message.text.replace("**", "").replace("**", "")}</p>
                  {message.spec && (
                    <div className="mt-3 rounded-xl border border-[#5B4AF7]/40 bg-[#5B4AF7]/10 p-3">
                      <p className="flex items-center gap-1.5 text-xs font-semibold"><Check size={12} aria-hidden /> {message.spec.name} · {message.spec.widgets.length} widgets</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {message.spec.widgets.map((w, i) => <span key={i} className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[10px] text-white/70">{w.type}</span>)}
                      </div>
                      <button type="button" className="mt-3 flex items-center gap-1 rounded-lg bg-[#5B4AF7] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#6D5DFF]" onClick={() => apply(message.spec!)}>Add screen <ArrowRight size={12} aria-hidden /></button>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {flow && (
              <div className="flex justify-start">
                <div className="max-w-[86%] rounded-2xl rounded-bl-sm border border-emerald-500/40 bg-emerald-500/5 px-4 py-3 text-xs">
                  <p className="font-semibold">Generated flow · {flow.nodes.length} steps</p>
                  <ol className="mt-2 list-decimal pl-5 font-mono text-[10px] text-white/60">{flow.nodes.map((n, i) => <li key={i}>{n.body.type}</li>)}</ol>
                  <p className="mt-2 text-[10px] text-white/45">Attaches to the selected widget&apos;s tap, or to the screen&apos;s On load if nothing is selected.</p>
                  <button type="button" className="mt-3 flex items-center gap-1 rounded-lg bg-[#5B4AF7] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#6D5DFF]" onClick={applyFlow}>Add flow <ArrowRight size={12} aria-hidden /></button>
                </div>
              </div>
            )}
            {busy && <div className="flex justify-start"><div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-xs text-white/50"><Loader2 size={13} className="animate-spin" aria-hidden /> Thinking…</div></div>}
          </div>
        )}
      </div>

      <div className="border-t border-white/10 bg-[#17181d] p-4">
        <div className="mx-auto flex max-w-2xl items-end gap-2 rounded-2xl border border-white/10 bg-[#1e2026] p-2 focus-within:border-[#5B4AF7]/70">
          <textarea aria-label="AI prompt" rows={1} className="max-h-28 min-h-[38px] flex-1 resize-none bg-transparent px-2 py-2 text-xs text-white outline-none placeholder:text-white/30" placeholder="Message AI assistant…" value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
          {flow && <button type="button" className="h-9 shrink-0 rounded-xl bg-[#5B4AF7] px-3 text-[11px] font-medium text-white disabled:opacity-40 hover:bg-[#6D5DFF]" disabled={busy} onClick={applyFlow}>Add flow <ArrowRight size={12} aria-hidden /></button>}
          <button type="button" aria-label="Send prompt to AI" disabled={busy || !prompt.trim()} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#5B4AF7] text-white disabled:opacity-40 hover:bg-[#6D5DFF]" onClick={() => void send()}><Send size={14} aria-hidden /></button>
        </div>
        <p className="mx-auto mt-2 flex max-w-2xl items-center justify-center gap-1 text-[10px] text-white/30"><AlertCircle size={10} aria-hidden /> Generated screens are validated before insertion. No keys are stored in your project.</p>
      </div>
    </dialog>
  );
}
