"use client";

import { Braces, FileJson2, Plug, Plus, RotateCcw, Trash2, Upload, WandSparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { SimpleSelect } from "@/components/ui/select";
import { addConnection, addEndpoint, removeConnection, removeEndpoint, updateConnection, updateEndpoint } from "@/core/commands";
import { ENDPOINT_INPUT_TYPES, HTTP_METHODS, connectionsOf, headerEnvKey, parseOpenApi, supabaseConnection, supabaseEnvKey, type ConnectionKind, type ConnectionDefinition, type ConnectionHeader, type EndpointDefinition, type EndpointInputType, type FlowUsage, type HttpMethod } from "@/core/document";
import { PanelSection, SectionEmpty, focusSoon } from "@/shared/ui";
import { loadSecrets, saveSecret } from "./connection-secrets";
import { JsonEditor } from "@/features/code/JsonEditor";
import { selectDoc, useEditorStore } from "./store";

/** Text input that commits on blur/Enter: a half-typed name, URL or path is not valid yet. */
function CommitInput({ label, value, onCommit, className = "", placeholder, type }: { label: string; value: string; onCommit: (v: string) => void; className?: string; placeholder?: string; type?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const finish = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return (
    <input
      className={`studio-input min-w-0 font-mono ${className}`}
      aria-label={label}
      placeholder={placeholder}
      type={type}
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

const methodOptions = HTTP_METHODS.map((m) => ({ value: m, label: m }));
const typeOptions = ENDPOINT_INPUT_TYPES.map((t) => ({ value: t, label: t === "bool" ? "yes/no" : t }));
/** Runs a command; false (and the error shown) when it is refused. */
type Apply = (fn: Parameters<ReturnType<typeof useEditorStore.getState>["run"]>[0]) => boolean;

function Headers({ connection, projectId, apply }: { connection: ConnectionDefinition; projectId: string; apply: Apply }) {
  const [name, setName] = useState("");
  const [secrets, setSecrets] = useState(() => loadSecrets(projectId));
  const set = (headers: ConnectionHeader[]): boolean => apply((d) => updateConnection(d, connection.id, { headers }));
  const patch = (i: number, next: ConnectionHeader) => set(connection.headers.map((h, j) => (j === i ? next : h)));
  return (
    <div className="grid min-w-0 gap-1.5">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--studio-muted)]">Headers sent with every call</span>
      {connection.headers.map((h, i) => {
        const key = headerEnvKey(connection, h);
        return (
          <div key={i} role="group" aria-label={`Header ${h.name}`} className="grid min-w-0 gap-1 border-t border-[var(--studio-border)] pt-1.5">
            <div className="flex items-center gap-1.5">
              <CommitInput label={`Header name ${h.name}`} value={h.name} className="flex-1" onCommit={(n) => patch(i, { ...h, name: n })} />
              <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0" aria-label={`Remove header ${h.name}`} onClick={() => set(connection.headers.filter((_, j) => j !== i))}>
                <Trash2 size={12} aria-hidden />
              </button>
            </div>
            {h.secret ? (
                <input
                  className="studio-input min-w-0 font-mono"
                  type="password"
                  autoComplete="off"
                  aria-label={`Secret value of ${h.name}`}
                  placeholder="Value for Run (kept in this browser)"
                  value={secrets[key] ?? ""}
                  onChange={(e) => {
                    saveSecret(projectId, key, e.target.value);
                    setSecrets(loadSecrets(projectId));
                  }}
                />
            ) : (
              <CommitInput label={`Header value ${h.name}`} value={h.value ?? ""} placeholder="value" onCommit={(v) => patch(i, { ...h, value: v })} />
            )}
            <label className="flex items-start gap-2 pl-0.5 text-[11px] leading-snug text-[var(--studio-muted)]">
              <input type="checkbox" className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--studio-accent)]" aria-label={`${h.name} is secret`} checked={h.secret === true} onChange={(e) => patch(i, e.target.checked ? { name: h.name, secret: true } : { name: h.name, value: "" })} />
              <span className="min-w-0 break-words">
                Secret: not saved in the project, read from <code className="break-all">--dart-define={key}</code>
              </span>
            </label>
          </div>
        );
      })}
      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (set([...connection.headers, { name: name.trim(), value: "" }])) setName("");
        }}
      >
        <input className="studio-input min-w-0 flex-1 font-mono" aria-label={`New header of ${connection.name}`} placeholder="Authorization" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="studio-btn studio-btn-border shrink-0" aria-label={`Add header to ${connection.name}`} disabled={name.trim() === ""}>
          <Plus size={13} aria-hidden /> Header
        </button>
      </form>
    </div>
  );
}

function Endpoint({ connection, endpoint, apply }: { connection: ConnectionDefinition; endpoint: EndpointDefinition; apply: Apply }) {
  const [input, setInput] = useState("");
  const edit = (patch: Partial<Omit<EndpointDefinition, "id">>): boolean => apply((d) => updateEndpoint(d, connection.id, endpoint.id, patch));
  return (
    <li aria-label={`Endpoint ${endpoint.name}`} className="grid min-w-0 gap-1.5 rounded-md border border-[var(--studio-border)] bg-[var(--studio-panel)] p-2">
      <div className="flex items-center gap-1.5">
        <CommitInput label={`Endpoint name ${endpoint.name}`} value={endpoint.name} className="flex-1" onCommit={(name) => edit({ name })} />
        <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0" aria-label={`Remove endpoint ${endpoint.name}`} onClick={() => apply((d) => removeEndpoint(d, connection.id, endpoint.id))}>
          <Trash2 size={12} aria-hidden />
        </button>
      </div>
      <div className="flex items-center gap-1.5">
        <SimpleSelect label={`Method of ${endpoint.name}`} value={endpoint.method} options={methodOptions} className="w-[84px]! shrink-0" onValueChange={(m) => edit({ method: m as HttpMethod })} />
        <CommitInput label={`Path of ${endpoint.name}`} value={endpoint.path} className="flex-1" placeholder="/users/{id}" onCommit={(path) => edit({ path })} />
      </div>
      {connection.kind === "graphql" && (
        <label className="grid gap-1">
          <span className="text-[11px] text-[var(--studio-muted)]">Operation (query or mutation)</span>
          <textarea aria-label={`Operation of ${endpoint.name}`} rows={3} spellCheck={false} className="studio-input font-mono text-[11px]" placeholder={"query GetUser($id: ID!) { user(id: $id) { name } }"} value={endpoint.query ?? ""} onChange={(e) => edit({ query: e.target.value })} />
        </label>
      )}
      {endpoint.inputs.map((i) => (
        <div key={i.name} className="flex items-center gap-1.5">
          <code className="min-w-0 flex-1 truncate text-xs">{i.name}</code>
          <SimpleSelect label={`Type of ${i.name}`} value={i.type} options={typeOptions} className="w-[84px]! shrink-0" onValueChange={(t) => edit({ inputs: endpoint.inputs.map((x) => (x.name === i.name ? { ...x, type: t as EndpointInputType } : x)) })} />
          <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0" aria-label={`Remove input ${i.name}`} onClick={() => edit({ inputs: endpoint.inputs.filter((x) => x.name !== i.name) })}>
            <Trash2 size={12} aria-hidden />
          </button>
        </div>
      ))}
      <details className="grid gap-1">
        <summary className="cursor-pointer text-[11px] text-[var(--studio-muted)]">Preview response (mock JSON)</summary>
        <textarea
          aria-label={`Preview response for ${endpoint.name}`}
          rows={3}
          spellCheck={false}
          className="studio-input font-mono text-[11px]"
          placeholder={'{"id": 1, "title": "Example"} — used only in Preview'}
          value={endpoint.mockBody ?? ""}
          onChange={(e) => edit({ mockBody: e.target.value })}
        />
        <p className="text-[10px] text-[var(--studio-muted)]">Only in Preview: the generated client returns this body with status 200. A real export always calls the API. Leave empty to make a real call in Preview too.</p>
      </details>
      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (edit({ inputs: [...endpoint.inputs, { name: input.trim(), type: "string" }] })) setInput("");
        }}
      >
        <input className="studio-input min-w-0 flex-1 font-mono" aria-label={`New input of ${endpoint.name}`} placeholder="input name (id, limit…)" value={input} onChange={(e) => setInput(e.target.value)} />
        <button type="submit" className="studio-btn studio-btn-border shrink-0" aria-label={`Add input to ${endpoint.name}`} disabled={input.trim() === ""}>
          <Plus size={13} aria-hidden /> Input
        </button>
      </form>
    </li>
  );
}

/** A Supabase connection: the project URL (public) and the anon key, which is a secret kept in this browser and sent to Run only. */
function SupabaseCard({ connection, projectId, apply }: { connection: ConnectionDefinition; projectId: string; apply: Apply }) {
  const key = supabaseEnvKey(connection);
  const [secrets, setSecrets] = useState(() => loadSecrets(projectId));
  return (
    <li aria-label={`Connection ${connection.name}`} className="studio-card grid min-w-0 gap-2">
      <div className="flex items-center gap-1.5">
        <CommitInput label={`Connection name ${connection.name}`} value={connection.name} className="flex-1" onCommit={(n) => apply((d) => updateConnection(d, connection.id, { name: n }))} />
        <span className="shrink-0 rounded-full bg-[var(--studio-panel-2)] px-1.5 text-[10px] font-medium text-[var(--studio-muted)]">Supabase</span>
        <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0" aria-label={`Remove connection ${connection.name}`} onClick={() => apply((d) => removeConnection(d, connection.id))}>
          <Trash2 size={12} aria-hidden />
        </button>
      </div>
      <CommitInput label={`Project URL of ${connection.name}`} value={connection.baseUrl} placeholder="https://xxxx.supabase.co" onCommit={(baseUrl) => apply((d) => updateConnection(d, connection.id, { baseUrl }))} />
      <input
        className="studio-input min-w-0 font-mono"
        type="password"
        autoComplete="off"
        aria-label={`Anon key of ${connection.name}`}
        placeholder="Anon key for Run (kept in this browser)"
        value={secrets[key] ?? ""}
        onChange={(e) => {
          saveSecret(projectId, key, e.target.value);
          setSecrets(loadSecrets(projectId));
        }}
      />
      <p className="break-words text-[11px] text-[var(--studio-muted)]">
        The anon key is secret here: not saved in the project, read from <code className="break-all">--dart-define={key}</code>. Use it in flows with the Supabase blocks (Network).
      </p>
    </li>
  );
}

function Card({ connection, projectId, apply }: { connection: ConnectionDefinition; projectId: string; apply: Apply }) {
  const [name, setName] = useState("");
  const [method, setMethod] = useState<HttpMethod>("GET");
  const [path, setPath] = useState("");
  return (
    <li aria-label={`Connection ${connection.name}`} className="studio-card grid min-w-0 gap-2">
      <div className="flex items-center gap-1.5">
        <CommitInput label={`Connection name ${connection.name}`} value={connection.name} className="flex-1" onCommit={(n) => apply((d) => updateConnection(d, connection.id, { name: n }))} />
        <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0" aria-label={`Remove connection ${connection.name}`} onClick={() => apply((d) => removeConnection(d, connection.id))}>
          <Trash2 size={12} aria-hidden />
        </button>
      </div>
      <CommitInput label={`Base URL of ${connection.name}`} value={connection.baseUrl} onCommit={(baseUrl) => apply((d) => updateConnection(d, connection.id, { baseUrl }))} />
      <Headers key={connection.headers.map((h) => h.name).join("|")} connection={connection} projectId={projectId} apply={apply} />
      <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--studio-muted)]">Endpoints</span>
      <ul className="grid gap-1.5">
        {connection.endpoints.map((e) => (
          <Endpoint key={e.id} connection={connection} endpoint={e} apply={apply} />
        ))}
      </ul>
      <form
        className="grid min-w-0 gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (apply((d) => addEndpoint(d, connection.id, { name, method, path }))) {
            setName("");
            setPath("");
          }
        }}
      >
        <div className="flex items-center gap-1.5">
          <input className="studio-input min-w-0 flex-1 font-mono" aria-label={`New endpoint of ${connection.name}`} placeholder="getUser" value={name} onChange={(e) => setName(e.target.value)} />
          <SimpleSelect label={`Method of the new endpoint of ${connection.name}`} value={method} options={methodOptions} className="w-[84px]! shrink-0" onValueChange={(m) => setMethod(m as HttpMethod)} />
        </div>
        <div className="flex items-center gap-1.5">
          <input className="studio-input min-w-0 flex-1 font-mono" aria-label={`Path of the new endpoint of ${connection.name}`} placeholder="/users/{id}" value={path} onChange={(e) => setPath(e.target.value)} />
          <button type="submit" className="studio-btn studio-btn-border shrink-0" aria-label={`Add endpoint to ${connection.name}`} disabled={name.trim() === "" || path.trim() === ""}>
            <Plus size={13} aria-hidden /> Add
          </button>
        </div>
      </form>
    </li>
  );
}

const kindLabel = (k: ConnectionKind) => (k === "supabase" ? "Supabase" : k === "graphql" ? "GraphQL" : k === "websocket" ? "WebSocket" : k === "sse" ? "SSE" : "REST");

/** Backends: REST (base URL, headers, named endpoints) and Supabase (project URL, anon key). */
/** Paste an OpenAPI 3 JSON document: it becomes a REST connection with one endpoint per operation. */
function OpenApiImportDialog({ open, onClose, apply }: { open: boolean; onClose: () => void; apply: Apply }) {
  const ref = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const parsed = useMemo(() => (text.trim() ? parseOpenApi(text) : null), [text]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  const format = () => {
    try {
      setText(JSON.stringify(JSON.parse(text), null, 2));
    } catch {
      // Monaco already shows the syntax error; leave the draft untouched.
    }
  };
  const loadExample = () => setText(JSON.stringify({
    openapi: "3.0.0",
    info: { title: "My API" },
    servers: [{ url: "https://api.example.com" }],
    paths: { "/users/{id}": { get: { operationId: "getUser", parameters: [{ in: "path", name: "id", schema: { type: "string" } }], responses: { "200": { content: { "application/json": { example: { id: "1", name: "Ada" } } } } } } } },
  }, null, 2));
  const readFile = (file: File | undefined) => {
    if (!file) return;
    void file.text().then(setText);
  };
  const doImport = () => {
    if (!parsed?.ok) return;
    const { name, baseUrl, endpoints } = parsed.value;
    const ok = apply((d) => {
      const added = addConnection(d, { name, baseUrl });
      if (!added.ok || !added.doc) return added;
      let doc = added.doc;
      const cid = connectionsOf(doc).at(-1)?.id ?? "";
      for (const e of endpoints) {
        const created = addEndpoint(doc, cid, { name: e.name, method: e.method, path: e.path, inputs: e.inputs });
        if (!created.ok || !created.doc) return created;
        doc = created.doc;
        if (e.mockBody) {
          const eid = connectionsOf(doc).find((c) => c.id === cid)?.endpoints.at(-1)?.id;
          const mocked = updateEndpoint(doc, cid, eid ?? "", { mockBody: e.mockBody });
          if (!mocked.ok || !mocked.doc) return mocked;
          doc = mocked.doc;
        }
      }
      return { ok: true as const, doc, meta: { label: `Imported ${endpoints.length} endpoints` } };
    });
    if (ok) onClose();
  };
  if (!open) return null;
  return (
    <dialog ref={ref} aria-labelledby="openapi-title" className="m-auto flex h-[min(760px,92vh)] w-[min(980px,96vw)] flex-col rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-0 text-[var(--studio-text)] backdrop:bg-black/60" onClose={onClose}>
      <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--studio-border)] px-5 py-3">
        <div>
          <h2 id="openapi-title" className="flex items-center gap-2 text-sm font-semibold"><Braces size={14} aria-hidden /> Import OpenAPI 3</h2>
          <p className="mt-0.5 text-[11px] text-[var(--studio-muted)]">Paste a JSON document · one connection, one endpoint per operation · example responses become preview mocks</p>
        </div>
        <button type="button" className="studio-btn studio-icon-btn" aria-label="Close OpenAPI import" onClick={onClose}><X size={15} aria-hidden /></button>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[var(--studio-border)] px-5 py-2">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">Document</span>
        <button type="button" className="studio-btn studio-btn-border h-7" aria-label="Load example OpenAPI document" onClick={loadExample}><FileJson2 size={13} aria-hidden /> Example</button>
        <button type="button" className="studio-btn studio-btn-border h-7" aria-label="Open a JSON file" onClick={() => fileRef.current?.click()}><Upload size={13} aria-hidden /> Open file</button>
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" aria-label="OpenAPI JSON file" onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" className="studio-btn studio-btn-border h-7" aria-label="Format JSON" disabled={!text.trim()} onClick={format}><WandSparkles size={13} aria-hidden /> Format</button>
        <button type="button" className="studio-btn studio-icon-btn h-7 w-7" aria-label="Clear document" disabled={!text} onClick={() => setText("")}><RotateCcw size={12} aria-hidden /></button>
        <span className={`ml-auto text-[11px] ${parsed?.ok ? "text-[var(--studio-accent)]" : parsed ? "text-[var(--studio-danger,#dc2626)]" : "text-[var(--studio-muted)]"}`} role="status">
          {parsed?.ok ? `${parsed.value.endpoints.length} endpoint${parsed.value.endpoints.length === 1 ? "" : "s"} detected` : parsed ? "Invalid document" : "Waiting for a document"}
        </span>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(260px,340px)] gap-4 p-5">
        <section className="flex min-h-0 flex-col gap-1.5" aria-label="JSON document">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] font-semibold text-[var(--studio-muted)]">OpenAPI document (JSON)</span>
            <span className="font-mono text-[10px] text-[var(--studio-muted)]">{text.length} chars</span>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-[var(--studio-border)] bg-[#1e1e1e]">
            <JsonEditor value={text} onChange={setText} label="OpenAPI JSON" />
          </div>
        </section>
        <aside className="flex min-h-0 flex-col gap-2" aria-label="Import preview">
          <span className="text-[11px] font-semibold text-[var(--studio-muted)]">What will be created</span>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel-2)] p-2">
            {parsed?.ok ? (
              <div className="grid gap-2">
                <div className="rounded-md border border-[var(--studio-border)] bg-[var(--studio-panel)] p-2">
                  <div className="text-xs font-semibold">{parsed.value.name}</div>
                  <div className="break-all font-mono text-[10px] text-[var(--studio-muted)]">{parsed.value.baseUrl || "(no server URL)"}</div>
                  <div className="mt-1 text-[10px] text-[var(--studio-muted)]">{parsed.value.endpoints.length} endpoint{parsed.value.endpoints.length === 1 ? "" : "s"}</div>
                </div>
                <ul className="grid gap-1">
                  {parsed.value.endpoints.map((e, i) => (
                    <li key={i} className="rounded-md border border-[var(--studio-border)] bg-[var(--studio-panel)] px-2 py-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-[var(--studio-accent-soft)] px-1 font-mono text-[9px] font-semibold text-[var(--studio-accent)]">{e.method}</span>
                        <code className="min-w-0 flex-1 truncate text-[11px]" title={e.path}>{e.path}</code>
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-[var(--studio-muted)]" title={e.inputs.map((x) => `${x.name}: ${x.type}`).join(" · ")}>
                        {e.inputs.length ? e.inputs.map((x) => `${x.name}: ${x.type}`).join(" · ") : "no inputs"}{e.mockBody ? " · mock" : ""}
                      </div>
                    </li>
                  ))}
                </ul>
                {parsed.warnings.map((w, i) => <p key={i} role="status" className="text-[10px] text-[var(--studio-warn)]">{w}</p>)}
              </div>
            ) : parsed ? (
              <p role="alert" className="text-xs leading-relaxed" style={{ color: "var(--studio-danger,#dc2626)" }}>{parsed.error}</p>
            ) : (
              <p className="text-xs leading-relaxed text-[var(--studio-muted)]">Load an example, open a file or paste a document. The endpoint list appears here as you type.</p>
            )}
          </div>
        </aside>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--studio-border)] px-5 py-3">
        <p className="text-[10px] text-[var(--studio-muted)]">OpenAPI 3.x JSON · example responses are used only in Preview</p>
        <div className="flex gap-2">
          <button type="button" className="studio-btn studio-btn-border" onClick={onClose}>Cancel</button>
          <button type="button" className="studio-btn studio-btn-primary" aria-label="Import endpoints" disabled={!parsed?.ok} onClick={doImport}>Import</button>
        </div>
      </div>
    </dialog>
  );
}

export function ConnectionsSection() {
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [kind, setKind] = useState<ConnectionKind>("rest");
  const [error, setError] = useState<string | null>(null);
  const [usages, setUsages] = useState<FlowUsage[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const apply: Apply = (fn) => {
    const result = run(fn);
    setError(result.ok ? null : result.error.message);
    setUsages(result.ok ? [] : (result.error.usages ?? []));
    return result.ok;
  };
  const openUsage = (usage: FlowUsage) => {
    const store = useEditorStore.getState();
    if (usage.screenId) store.setActiveScreen(usage.screenId);
    if (usage.nodeId) store.select(usage.nodeId);
    store.requestFlow({ nodeId: usage.nodeId || null, screenId: usage.screenId, path: usage.path });
  };
  const connections = connectionsOf(doc);
  const kinds: ConnectionKind[] = supabaseConnection(doc) ? ["rest", "graphql", "websocket", "sse"] : ["rest", "supabase", "graphql", "websocket", "sse"];
  const current: ConnectionKind = kinds.includes(kind) ? kind : "rest";
  return (
    <PanelSection
      title="Connections"
      icon={Plug}
      count={connections.length}
      storageKey="studio.logic.connections"
      action={({ expand }) => (
        <div className="flex gap-1">
          <button type="button" className="studio-btn studio-btn-border h-6 shrink-0 px-2" aria-label="Import OpenAPI" onClick={() => { expand(); setImportOpen(true); }}>
            Import
          </button>
          <button
            type="button"
            className="studio-btn studio-btn-border h-6 shrink-0 px-2"
            aria-label="New connection"
            onClick={() => {
              expand();
              focusSoon("connection-name-input");
            }}
          >
            <Plus size={12} aria-hidden /> Add
          </button>
        </div>
      )}
    >
      {connections.length === 0 && (
        <SectionEmpty icon={Plug} title="No connections yet">
          A REST backend (base URL, headers and named endpoints, called from a flow with <b>Call endpoint</b>) or Supabase (sign in and table blocks). Tokens, API keys and the anon key are secrets: they are never saved in the project.
        </SectionEmpty>
      )}
      {connections.length > 0 && (
        <ul className="grid gap-2" aria-label="Connection list">
          {connections.map((c) => (c.kind === "supabase" ? <SupabaseCard key={c.id} connection={c} projectId={doc.id} apply={apply} /> : <Card key={c.id} connection={c} projectId={doc.id} apply={apply} />))}
        </ul>
      )}
      <form
        className="grid min-w-0 gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (apply((d) => addConnection(d, { name, baseUrl, kind: current }))) {
            setName("");
            setBaseUrl("");
          }
        }}
      >
        <div className="flex items-center gap-1.5">
          <SimpleSelect label="Connection type" value={current} options={kinds.map((k) => ({ value: k, label: kindLabel(k) }))} className="w-[104px]! shrink-0" onValueChange={(k) => setKind(k as ConnectionKind)} />
          <input id="connection-name-input" className="studio-input min-w-0 flex-1 font-mono" aria-label="Connection name" placeholder={current === "supabase" ? "supabase" : current === "graphql" ? "graphql" : current === "websocket" ? "socket" : current === "sse" ? "events" : "api"} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex items-center gap-1.5">
          <input className="studio-input min-w-0 flex-1 font-mono" aria-label={current === "supabase" ? "Project URL" : "Base URL"} placeholder={current === "supabase" ? "https://xxxx.supabase.co" : current === "websocket" ? "wss://api.example.com/ws" : current === "graphql" ? "https://api.example.com/graphql" : "https://api.example.com/v1"} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
          <button type="submit" className="studio-btn studio-btn-border shrink-0" aria-label="Add connection" disabled={name.trim() === "" || baseUrl.trim() === ""}>
            <Plus size={13} aria-hidden /> Add
          </button>
        </div>
      </form>
      {error && (
        <p role="alert" className="text-[11px] text-[var(--studio-danger,#dc2626)]">
          {error}
        </p>
      )}
      {error && usages.length > 0 && (
        <div className="grid gap-1" aria-label="Blocks using this connection">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">Open the block</span>
          {usages.map((usage, i) => (
            <button key={`${usage.nodeId}:${usage.path}:${i}`} type="button" className="studio-btn studio-btn-border w-full justify-start text-left text-[11px]" aria-label={`Open ${usage.label}`} onClick={() => openUsage(usage)}>
              <span className="min-w-0 truncate">{usage.label}</span>
              <code className="ml-auto shrink-0 text-[10px] text-[var(--studio-muted)]">{usage.path}</code>
            </button>
          ))}
        </div>
      )}
      <OpenApiImportDialog open={importOpen} onClose={() => setImportOpen(false)} apply={apply} />
    </PanelSection>
  );
}
