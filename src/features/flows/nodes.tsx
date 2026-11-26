"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { ArrowLeftCircle, Ban, Clock, Compass, FunctionSquare, GitFork, MessageSquare, Play, Plus, Repeat, RotateCw, Variable, type LucideIcon } from "lucide-react";
import { createContext, useContext } from "react";
import { portsOf, type FlowPort, type NodeBody, type NodeKind } from "@/core/document";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { KIND_LABEL, nodeSummary, type FlowCtx } from "./NodeForm";

export const KIND_ICON: Record<NodeKind, LucideIcon> = {
  update: Variable,
  call: FunctionSquare,
  if: GitFork,
  repeat: Repeat,
  while: RotateCw,
  navigate: Compass,
  back: ArrowLeftCircle,
  snackbar: MessageSquare,
  wait: Clock,
  terminate: Ban,
};

export const PORT_LABEL: Record<FlowPort, string> = { next: "next", then: "✓ true", else: "✗ false", body: "body", error: "✗ error" };
const PORT_TONE: Record<FlowPort, string> = { next: "var(--studio-accent)", then: "#3fb950", else: "#f85149", body: "#d29922", error: "#f85149" };

export type StepData = { body: NodeBody; linked: boolean; freePorts: FlowPort[] };
export type StepNodeType = Node<StepData, "step">;
export type StartNodeType = Node<{ freePorts: FlowPort[]; eventLabel: string }, "start">;

/** What the nodes need from the editor: the add menu and the summary context. */
export const FlowEditorContext = createContext<{ ctx: FlowCtx; kinds: { kind: NodeKind; disabled?: string }[]; addAt: (from: string, port: FlowPort, kind: NodeKind) => void } | null>(null);
const useEditor = () => {
  const v = useContext(FlowEditorContext);
  if (!v) throw new Error("FlowEditorContext missing");
  return v;
};

/** "+" under a free port: pick the next node. */
function AddButton({ from, port, label }: { from: string; port: FlowPort; label: string }) {
  const { kinds, addAt } = useEditor();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="nodrag nopan grid h-4 w-4 place-items-center rounded-full border border-[var(--studio-border)] bg-[var(--studio-panel)] text-[var(--studio-muted)] hover:text-[var(--studio-text)]" aria-label={label} title={label}>
          <Plus size={10} aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="center" className="grid w-52 gap-0.5 p-1">
        {kinds.map(({ kind, disabled }) => {
          const Icon = KIND_ICON[kind];
          return (
            <button key={kind} type="button" disabled={Boolean(disabled)} title={disabled} className="nodrag flex items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--studio-hover)] disabled:opacity-40" onClick={() => addAt(from, port, kind)}>
              <Icon size={13} aria-hidden /> {KIND_LABEL[kind]}
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}

/** Output ports along the bottom edge, each with its label and a "+" when it has no link yet. */
function Ports({ id, ports, free }: { id: string; ports: FlowPort[]; free: FlowPort[] }) {
  return (
    <div className="flex justify-around gap-2 pt-1">
      {ports.map((port) => (
        <div key={port} className="relative flex min-w-[44px] flex-col items-center gap-1 pb-2">
          <span className="text-[10px]" style={{ color: PORT_TONE[port] }}>
            {PORT_LABEL[port]}
          </span>
          {free.includes(port) && <AddButton from={id} port={port} label={`Add a node after ${id === "start" ? "Start" : "this node"} (${PORT_LABEL[port]})`} />}
          <Handle type="source" id={port} position={Position.Bottom} style={{ background: PORT_TONE[port], width: 9, height: 9, bottom: -4 }} />
        </div>
      ))}
    </div>
  );
}

export function StartNode({ id, data }: NodeProps<StartNodeType>) {
  return (
    <div className="min-w-[170px] rounded-xl border border-[var(--studio-accent)] bg-[var(--studio-panel)] px-3 pt-2 shadow-lg">
      <div className="flex items-center gap-2 text-xs font-semibold">
        <Play size={13} aria-hidden className="text-[var(--studio-accent)]" /> {data.eventLabel}
      </div>
      <p className="text-[11px] text-[var(--studio-muted)]">Runs when this happens</p>
      <Ports id={id} ports={["next"]} free={data.freePorts} />
    </div>
  );
}

export function StepNode({ id, data, selected }: NodeProps<StepNodeType>) {
  const { ctx } = useEditor();
  const Icon = KIND_ICON[data.body.type];
  const ports = portsOf(data.body);
  return (
    <div
      className="min-w-[190px] max-w-[240px] rounded-xl border bg-[var(--studio-panel)] px-3 pt-2 shadow-lg"
      style={{ borderColor: selected ? "var(--studio-accent)" : "var(--studio-border)", opacity: data.linked ? 1 : 0.55, outline: selected ? "1px solid var(--studio-accent)" : undefined }}
      aria-label={`${KIND_LABEL[data.body.type]}${data.linked ? "" : " (not connected)"}`}
    >
      <Handle type="target" id="in" position={Position.Top} style={{ width: 9, height: 9, top: -4 }} />
      <div className="flex items-center gap-2 text-xs font-semibold">
        <Icon size={13} aria-hidden /> {KIND_LABEL[data.body.type]}
      </div>
      <p className="truncate font-mono text-[11px] text-[var(--studio-muted)]" title={nodeSummary(data.body, ctx)}>
        {nodeSummary(data.body, ctx)}
      </p>
      {!data.linked && <p className="text-[10px]" style={{ color: "var(--studio-warn)" }}>Not connected: not exported</p>}
      {ports.length > 0 ? <Ports id={id} ports={ports} free={data.freePorts} /> : <div className="pb-2" />}
    </div>
  );
}

export const nodeTypes = { start: StartNode, step: StepNode };
