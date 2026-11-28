"use client";

import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type NodeChangeset,
  type OnNodeDrag,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ChevronDown, ChevronRight, Search, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FLOW_NAME_MAX,
  START,
  addNode,
  callCounts,
  connect,
  defaultBody,
  disconnect,
  flowStructure,
  functionsOf,
  moveNode,
  portsOf,
  removeNode,
  updateBody,
  connectionsOf,
  findFlows,
  walkSteps,
  supabaseConnection,
  type ProjectDocument,
  type FlowAction,
  type FlowPort,
  type FlowValueType,
  type NodeBody,
  type NodeKind,
} from "@/core/document";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { useVisibleVariables } from "@/features/inspector/variables";
import { DraftInput } from "./fields";
import { SuggestContext } from "@/features/inspector/suggest";
import { NodeForm, KIND_LABEL, type FlowCtx } from "./NodeForm";
import { ALL_KINDS, FlowEditorContext, KIND_GROUPS, KIND_ICON, nodeTypes, portLabel, type StartNodeType, type StepNodeType } from "./nodes";
import type { OperandScope } from "./fields";

const NODE_DRAG_TYPE = "application/x-flow-node";
const OFFSET: Record<FlowPort, { x: number; y: number }> = { next: { x: 0, y: 150 }, then: { x: -150, y: 150 }, else: { x: 150, y: 150 }, body: { x: -150, y: 150 }, error: { x: 220, y: 100 } };

/** The call results (name, type) visible at `target`: those of the call nodes on the chain of ancestors that run before it. */
function outputsBefore(flow: FlowAction, target: string): OperandScope["outputs"] {
  const parent = new Map(flow.edges.map((e) => [e.to, e] as const));
  const nodes = new Map(flow.nodes.map((n) => [n.id, n] as const));
  const found: OperandScope["outputs"] = [];
  let edge = parent.get(target);
  const seen = new Set<string>();
  while (edge && !seen.has(edge.from)) {
    seen.add(edge.from);
    const from = nodes.get(edge.from);
    // Reaching a node through a branch port: the parent's own result is visible only after its `next` link.
    if (from && edge.port === "next") {
      const b = from.body;
      if (b.type === "call" && b.output) found.unshift({ name: b.output.name, type: b.output.type });
      if (b.type === "http" || b.type === "endpoint") {
        if (b.status) found.unshift({ name: b.status.name, type: "int" });
        if (b.output) found.unshift({ name: b.output.name, type: "string" });
      }
    }
    edge = parent.get(edge.from);
  }
  return found;
}

/** Why a palette block cannot be added yet, or `undefined` when it can. Kept in one place so every block explains itself. */
function disabledReason(kind: NodeKind, doc: ProjectDocument, variables: readonly { type: string }[], hasEndpoint: boolean): string | undefined {
  const has = (type: string) => variables.some((v) => v.type === type);
  const sb = kind.startsWith("supabase");
  if (sb && !supabaseConnection(doc)) return "Add a Supabase connection in the Logic tab first";
  if (sb && (kind === "supabaseTable" || kind === "supabaseStream" || kind === "supabaseRpc" || kind === "supabaseFunction") && !has("json")) return "Create a JSON variable in the Logic tab first";
  if (sb && (kind === "supabaseStorage" || kind === "supabaseUser") && !has("string")) return "Create a text variable in the Logic tab first";
  if (kind === "supabaseUser" && !has("bool")) return "Create a yes/no variable in the Logic tab first";
  if (kind === "parseJson" && !has("json")) return "Create a JSON variable in the Logic tab first";
  if (kind === "jsonGet" && !has("json")) return "Create a JSON variable in the Logic tab first";
  if (kind === "jsonGet" && !has("string") && !has("int") && !has("double") && !has("bool")) return "Create a text, number or yes/no variable to fill first";
  if ((kind === "update" || kind === "setMany") && !variables.some((v) => v.type !== "json")) return "Create a variable in the Logic tab first";
  if (kind === "forEach" && variables.filter((v) => v.type === "json").length < 2) return "Create two JSON variables in the Logic tab first";
  if (kind === "navigate" && doc.screens.length === 0) return "No screen to go to";
  if (kind === "endpoint" && !hasEndpoint) return "Add a connection with an endpoint in the Logic tab first";
  return undefined;
}

/** The first endpoint of the project, for a new endpoint block. */
const firstEndpoint = (doc: ProjectDocument) => {
  for (const c of connectionsOf(doc)) if (c.endpoints[0]) return { connectionId: c.id, endpointId: c.endpoints[0].id, inputs: c.endpoints[0].inputs };
  return undefined;
};

function EditorBody({ flow, event, eventLabel, title, onChange, onClose }: { flow: FlowAction; event: FlowValueType | null; eventLabel: string; title: string; onChange: (next: FlowAction) => string | null; onClose: () => void }) {
  const doc = useEditorStore(selectDoc);
  const flowRequest = useEditorStore((s) => s.flowRequest);
  const variables = useVisibleVariables();
  const rf = useReactFlow();
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  // A "block still in use" link can ask this editor to highlight the exact node.
  useEffect(() => {
    if (flowRequest?.nodeId && flow.nodes.some((n) => n.id === flowRequest.nodeId)) setSelected(flowRequest.nodeId);
  }, [flowRequest, flow.nodes]);
  const [dragging, setDragging] = useState<Record<string, { x: number; y: number }>>({});
  const [query, setQuery] = useState("");
  const [showUnavailable, setShowUnavailable] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const structure = useMemo(() => flowStructure(flow), [flow]);
  const linked = useMemo(() => new Set(flow.nodes.map((n) => n.id).filter((id) => !structure.orphans.includes(id))), [flow, structure]);

  const functionNames = useMemo(() => [...new Set([...functionsOf(doc).map((f) => f.name), ...callCounts(doc).keys()])].sort(), [doc]);
  const declared = useMemo(() => Object.fromEntries(functionsOf(doc).filter((f) => f.params).map((f) => [f.name, f])), [doc]);
  /** Names of every live stream in the project, so “stop listening” can offer a real choice. */
  const streamKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const flow of findFlows(doc)) walkSteps(flowStructure(flow).steps, (step) => { if (step.type === "supabaseStream") keys.add(step.key); });
    return [...keys].sort();
  }, [doc]);
  const ctx: FlowCtx = useMemo(() => ({ variables, screens: doc.screens.map((s) => ({ id: s.id, name: s.name, route: s.route })), functionNames, declared, streamKeys, event, connections: connectionsOf(doc) }), [variables, doc, functionNames, declared, streamKeys, event]);

  const apply = useCallback(
    (result: { flow: FlowAction; error?: undefined } | { error: string } | FlowAction) => {
      const next = "type" in result ? result : (result as { flow?: FlowAction }).flow;
      if (!next) {
        setError((result as { error: string }).error);
        return null;
      }
      const refusal = onChange(next);
      setError(refusal);
      return refusal === null ? next : null;
    },
    [onChange],
  );

  const kinds = useMemo(() => {
    const endpoint = firstEndpoint(doc);
    return ALL_KINDS.map((kind) => ({ kind, disabled: disabledReason(kind, doc, variables, endpoint !== undefined) }));
  }, [variables, doc]);

  const bodyFor = useCallback((kind: NodeKind): NodeBody | null => defaultBody(kind, {
    variableId: variables.find((v) => v.type !== "json")?.id,
    screenId: doc.screens[0]?.id,
    jsonVariableId: variables.find((v) => v.type === "json")?.id,
    jsonVariableIds: variables.filter((v) => v.type === "json").map((v) => v.id),
    scalarVariableId: variables.find((v) => v.type !== "json")?.id,
    textVariableId: variables.find((v) => v.type === "string")?.id,
    endpoint: firstEndpoint(doc),
    hasSupabase: supabaseConnection(doc) !== undefined,
  }), [variables, doc]);

  const free = (id: string, ports: FlowPort[]) => ports.filter((p) => !flow.edges.some((e) => e.from === id && e.port === p));

  const addAt = useCallback(
    (from: string, port: FlowPort, kind: NodeKind) => {
      const body = bodyFor(kind);
      if (!body) return;
      const origin = from === START ? (flow.start ?? { x: 0, y: 0 }) : (flow.nodes.find((n) => n.id === from)?.position ?? { x: 0, y: 0 });
      const result = addNode(flow, body, { x: origin.x + OFFSET[port].x, y: origin.y + OFFSET[port].y }, { from, port });
      const applied = apply(result);
      if (applied && result.nodeId) setSelected(result.nodeId);
    },
    [apply, bodyFor, flow],
  );

  /** The last node of the main chain (Start → next → next …) that can still take a `next` link, or Start when the chain is empty. */
  const chainEnd = (): string => {
    let at = START;
    const seen = new Set<string>();
    for (;;) {
      const edge = flow.edges.find((e) => e.from === at && e.port === "next");
      if (!edge || seen.has(edge.to)) return at;
      seen.add(edge.to);
      at = edge.to;
    }
  };

  /** Palette click: attach to the selected node's first free port, else to the end of the main chain, else leave it unlinked near the middle. */
  const addFromPalette = (kind: NodeKind) => {
    const body = bodyFor(kind);
    if (!body) return;
    const anchor = selected ?? chainEnd();
    const node = flow.nodes.find((n) => n.id === anchor);
    const ports: FlowPort[] = anchor === START ? ["next"] : node ? portsOf(node.body) : [];
    const port = ports.find((p) => !flow.edges.some((e) => e.from === anchor && e.port === p));
    if (port) return addAt(anchor, port, kind);
    const view = rf.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    const applied = apply(addNode(flow, body, view));
    const id = addNode(flow, body, view).nodeId;
    if (applied && id) setSelected(id);
  };

  /** A node dropped from the palette lands where it is dropped, not linked yet (link it from a port). */
  const dropNode = (kind: NodeKind, position: { x: number; y: number }) => {
    const body = bodyFor(kind);
    if (!body) return;
    // Before the canvas is measured (or when the drop is not over it) the position can be NaN: the document only takes finite numbers.
    const at = { x: Number.isFinite(position.x) ? Math.round(position.x) : 0, y: Number.isFinite(position.y) ? Math.round(position.y) : 0 };
    const result = addNode(flow, body, at);
    if (apply(result) && result.nodeId) setSelected(result.nodeId);
  };

  const nodes: Node[] = useMemo(() => {
    const start: StartNodeType = { id: START, type: "start", position: dragging[START] ?? flow.start ?? { x: 0, y: 0 }, data: { freePorts: free(START, ["next"]), eventLabel }, deletable: false, selected: selected === START };
    const steps: StepNodeType[] = flow.nodes.map((n) => ({
      id: n.id,
      type: "step",
      position: dragging[n.id] ?? n.position,
      data: { body: n.body, linked: linked.has(n.id), freePorts: free(n.id, portsOf(n.body)) },
      selected: selected === n.id,
    }));
    return [start, ...steps];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow, dragging, selected, linked, eventLabel]);

  const edges: Edge[] = useMemo(
    () =>
      flow.edges.map((e) => ({
        id: `${e.from}:${e.port}`,
        source: e.from,
        sourceHandle: e.port,
        target: e.to,
        targetHandle: "in",
        type: "smoothstep",
        label: e.port === "next" ? undefined : portLabel(flow.nodes.find((n) => n.id === e.from)?.body, e.port),
        style: { stroke: e.port === "then" ? "#3fb950" : e.port === "else" || e.port === "error" ? "#f85149" : e.port === "body" ? "#d29922" : "var(--studio-muted)", strokeWidth: 1.5 },
        labelStyle: { fontSize: 10, fill: "var(--studio-muted)" },
        labelBgStyle: { fill: "var(--studio-panel)" },
        interactionWidth: 18,
        deletable: true,
      })),
    [flow.edges, flow.nodes],
  );

  const onNodesChange = (changeset: NodeChangeset) => {
    const changes: NodeChange[] = changeset.toArray();
    const moving = changes.filter((c) => c.type === "position" && c.position);
    if (moving.length) setDragging((d) => ({ ...d, ...Object.fromEntries(moving.map((c) => [c.id, (c as { position: { x: number; y: number } }).position])) }));
    for (const c of changes) if (c.type === "select" && c.selected) setSelected(c.id);
  };

  const onNodeDragStop: OnNodeDrag = (_e, node) => {
    setDragging((d) => {
      const { [node.id]: _gone, ...rest } = d;
      void _gone;
      return rest;
    });
    apply(moveNode(flow, node.id, { x: Math.round(node.position.x), y: Math.round(node.position.y) }));
  };

  const onConnect = (c: Connection) => {
    if (!c.source || !c.target || !c.sourceHandle) return;
    apply(connect(flow, c.source, c.sourceHandle as FlowPort, c.target));
  };

  const selectedNode = flow.nodes.find((n) => n.id === selected);
  const queryText = query.trim().toLowerCase();
  const palette = KIND_GROUPS.map((group) => ({
    ...group,
    items: group.kinds
      .map((kind) => ({ kind, disabled: kinds.find((k) => k.kind === kind)?.disabled }))
      .filter(({ kind, disabled }) => (showUnavailable || !disabled) && (queryText === "" || `${KIND_LABEL[kind]} ${kind}`.toLowerCase().includes(queryText))),
  })).filter((group) => group.items.length > 0);
  const paletteCount = palette.reduce((n, group) => n + group.items.length, 0);
  const remove = (id: string) => {
    apply(removeNode(flow, id));
    setSelected(null);
  };

  // Escape closes; Delete removes the selected node (the canvas handles it too, this covers focus outside the canvas).
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);

  return (
    <FlowEditorContext.Provider value={{ ctx, kinds, addAt }}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="flow-title"
        tabIndex={-1}
        className="fixed inset-0 z-40 flex flex-col bg-[var(--studio-bg)] text-[var(--studio-text)] outline-none"
        onKeyDown={(e) => {
          // A Radix menu or popover that is open closes itself on Escape (and marks the event handled); only then does Escape close the editor.
          if (e.key === "Escape" && !e.defaultPrevented) onClose();
        }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--studio-border)] px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <h2 id="flow-title" className="sr-only">
              Action flow {flow.name ?? ""}
            </h2>
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-xs text-[var(--studio-muted)]">Flow</span>
              <div className="flex max-w-[320px] flex-1">
                <DraftInput label="Flow name" value={flow.name ?? ""} placeholder="Name this flow" max={FLOW_NAME_MAX} onCommit={(name) => apply(name.trim() === "" ? (({ name: _n, ...rest }) => (void _n, rest))(flow) : { ...flow, name: name.trim() })} />
              </div>
            </div>
            <p className="truncate text-[11px] text-[var(--studio-muted)]">{title}. Drag nodes from the left onto the canvas, from a port to a node to link them, or press +. Preview runs it in real Flutter.</p>
          </div>
          <button type="button" className="studio-btn studio-btn-border" aria-label="Close action flow" onClick={onClose}>
            <X size={14} aria-hidden /> Done
          </button>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[188px_1fr] md:overflow-hidden lg:grid-cols-[188px_1fr_320px]">
          <aside aria-label="Nodes" className="flex max-h-[46vh] min-h-0 flex-col overflow-hidden border-b border-[var(--studio-border)] md:max-h-none md:border-b-0 md:border-r">
            <div className="grid gap-1.5 p-2 pb-1">
              <div className="flex items-center justify-between gap-2">
                <p className="studio-section-title">Add a node</p>
                <button
                  type="button"
                  className="studio-btn h-6 px-1.5 text-[10px] text-[var(--studio-muted)]"
                  aria-label={showUnavailable ? "Hide unavailable nodes" : "Show unavailable nodes"}
                  aria-pressed={showUnavailable}
                  title={showUnavailable ? "Show only nodes that can be added now" : "Also show nodes that need a variable or connection first"}
                  onClick={() => setShowUnavailable((v) => !v)}
                >
                  {showUnavailable ? "All" : "Ready"}
                </button>
              </div>
              <div className="relative">
                <Search size={12} aria-hidden className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[var(--studio-muted)]" />
                <input aria-label="Search nodes" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search nodes…" className="studio-input h-7 w-full pl-7" />
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
              {palette.map((group) => {
                const items = group.items;
                const isCollapsed = collapsed[group.title] === true;
                return (
                  <section key={group.title} className="mb-1.5">
                    <button
                      type="button"
                      className="flex w-full items-center gap-1 py-1 text-left"
                      aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${group.title} nodes`}
                      aria-expanded={!isCollapsed}
                      onClick={() => setCollapsed((c) => ({ ...c, [group.title]: !isCollapsed }))}
                    >
                      {isCollapsed ? <ChevronRight size={11} aria-hidden /> : <ChevronDown size={11} aria-hidden />}
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">{group.title}</span>
                      <span className="ml-auto font-mono text-[10px] text-[var(--studio-muted)]">{items.length}</span>
                    </button>
                    {!isCollapsed && (
                      <div className="grid gap-1">
                        {items.map(({ kind, disabled }) => {
                          const Icon = KIND_ICON[kind];
                          // The group already says "Supabase"; drop the prefix so long names fit the narrow palette.
                          const label = group.title === "Supabase" ? KIND_LABEL[kind].replace(/^Supabase: /, "") : KIND_LABEL[kind];
                          return (
                            <button
                              key={kind}
                              type="button"
                              draggable={!disabled}
                              disabled={Boolean(disabled)}
                              title={disabled}
                              className="studio-btn studio-btn-border h-auto min-h-7 w-full cursor-grab justify-start whitespace-normal py-1 text-left leading-tight disabled:cursor-not-allowed"
                              onDragStart={(e) => {
                                e.dataTransfer.setData(NODE_DRAG_TYPE, kind);
                                e.dataTransfer.effectAllowed = "copy";
                              }}
                              onClick={() => addFromPalette(kind)}
                            >
                              <Icon size={13} aria-hidden className="shrink-0" />
                              <span className="min-w-0">{label}</span>
                              {disabled && <span className="sr-only">— {disabled}</span>}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
              {paletteCount === 0 && (
                <p className="px-1 py-3 text-[11px] leading-relaxed text-[var(--studio-muted)]">
                  {queryText === "" ? "Every node needs a variable or connection first." : `No available node matches “${query}”. Try another word or show unavailable nodes.`}
                </p>
              )}
            </div>
            <p className="border-t border-[var(--studio-border)] px-2 py-1.5 text-[10px] leading-tight text-[var(--studio-muted)]">Drag onto the canvas, or click to add after the selected node.</p>
          </aside>
          <div
            className="relative h-[55vh] min-w-0 md:h-auto"
            aria-label="Flow canvas"
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes(NODE_DRAG_TYPE)) {
                e.preventDefault();
                e.dataTransfer.dropEffect = "copy";
              }
            }}
            onDrop={(e) => {
              const kind = e.dataTransfer.getData(NODE_DRAG_TYPE) as NodeKind;
              if (!kind || !ALL_KINDS.includes(kind)) return;
              e.preventDefault();
              dropNode(kind, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
            }}
          >
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              style={
                {
                  colorScheme: "dark",
                  "--xy-controls-button-background-color-default": "var(--studio-panel)",
                  "--xy-controls-button-background-color-hover-default": "var(--studio-hover)",
                  "--xy-controls-button-color-default": "var(--studio-text)",
                  "--xy-controls-button-border-color-default": "var(--studio-border)",
                } as React.CSSProperties
              }
              fitView
              fitViewOptions={{ padding: 0.3, maxZoom: 1 }}
              minZoom={0.2}
              maxZoom={1.6}
              deleteKeyCode={["Backspace", "Delete"]}
              proOptions={{ hideAttribution: true }}
              onNodesChange={onNodesChange}
              onNodeDragStop={onNodeDragStop}
              onConnect={onConnect}
              onNodeClick={(_e, n) => setSelected(n.id)}
              onPaneClick={() => setSelected(null)}
              onNodesDelete={(deleted) => {
                let next = flow;
                for (const n of deleted) if (n.id !== START) next = removeNode(next, n.id);
                apply(next);
                setSelected(null);
              }}
              onEdgesDelete={(deleted) => {
                let next = flow;
                for (const e of deleted) if (e.sourceHandle) next = disconnect(next, e.source, e.sourceHandle as FlowPort);
                apply(next);
              }}
            >
              <Background gap={20} />
              <Controls showInteractive={false} />
              <MiniMap pannable zoomable style={{ background: "var(--studio-panel)", border: "1px solid var(--studio-border)" }} maskColor="rgba(0,0,0,0.55)" nodeColor="#5b6472" nodeStrokeWidth={0} />
            </ReactFlow>
          </div>
          <aside aria-label="Node settings" className="max-h-[60vh] overflow-y-auto border-t border-[var(--studio-border)] p-3 md:max-h-none md:border-l md:border-t-0">
            {selectedNode ? (
              <div className="grid gap-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">{KIND_LABEL[selectedNode.body.type]}</h3>
                  <button type="button" className="studio-btn studio-icon-btn h-6 w-6 text-[var(--studio-muted)]" aria-label="Delete this node" onClick={() => remove(selectedNode.id)}>
                    <Trash2 size={13} aria-hidden />
                  </button>
                </div>
                <SuggestContext.Provider value={{ extra: [...outputsBefore(flow, selectedNode.id).map((o) => ({ id: `out:${o.name}`, group: "Result", label: o.name, token: `{{out.${o.name}}}`, hint: o.type })), ...(event ? [{ id: "event", group: "Event", label: "event", token: "{{event}}", hint: "value of the event" }] : [])] }}>
                  <NodeForm key={selectedNode.id} body={selectedNode.body} ctx={ctx} outputs={outputsBefore(flow, selectedNode.id)} onChange={(body) => apply(updateBody(flow, selectedNode.id, body))} />
                </SuggestContext.Provider>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-[var(--studio-muted)]">
                {selected === START ? "Start is the event that runs this flow. Connect it to the first node." : "Select a node to edit it. Select a link and press Delete to remove it."}
              </p>
            )}
            {structure.orphans.length > 0 && (
              <p role="status" className="mt-3 text-[11px]" style={{ color: "var(--studio-warn)" }}>
                {structure.orphans.length} node{structure.orphans.length === 1 ? " is" : "s are"} not connected to Start and will not run.
              </p>
            )}
          </aside>
        </div>
        <div className="border-t border-[var(--studio-border)] px-4 py-2 text-xs">
          {error ? (
            <p role="alert" style={{ color: "var(--studio-danger)" }}>
              Not applied: {error}
            </p>
          ) : (
            <p role="status" className="text-[var(--studio-muted)]">
              Saved as you edit. Undo works step by step.
            </p>
          )}
        </div>
      </div>
    </FlowEditorContext.Provider>
  );
}

/** FlutterFlow/n8n-style flow editor: a node graph (nodes, ports, links) in a full-screen overlay (not a top-layer dialog, so Radix menus open above it). */
export function FlowEditor(props: { flow: FlowAction; event: FlowValueType | null; eventLabel: string; title: string; open: boolean; onClose: () => void; onChange: (next: FlowAction) => string | null }) {
  if (!props.open) return null;
  return (
    <ReactFlowProvider>
      <EditorBody flow={props.flow} event={props.event} eventLabel={props.eventLabel} title={props.title} onChange={props.onChange} onClose={props.onClose} />
    </ReactFlowProvider>
  );
}
