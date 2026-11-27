"use client";

import { Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SimpleSelect } from "@/components/ui/select";
import { updateCustomWidget, renameCustomWidget } from "@/core/commands";
import {
  CUSTOM_PROP_TYPES,
  CUSTOM_WIDGET_PROP_LIMIT,
  FUNCTION_IMPORT_LIMIT,
  customWidgetsOf,
  functionBodyError,
  functionImportError,
  type CustomPropType,
  type CustomPropValue,
  type CustomWidgetDefinition,
  type CustomWidgetProp,
} from "@/core/document";
import { selectDoc, useEditorStore, type EditorState } from "@/features/editor/store";
import { BodyEditor } from "@/features/functions/FunctionEditorDialog";

const TYPE_OPTIONS = CUSTOM_PROP_TYPES.map((t) => ({ value: t, label: t === "widget" ? "widget (slot)" : t }));

/** Commits on blur/Enter: a half-typed identifier is not valid yet. */
function CommitInput({ value, label, mono, placeholder, onCommit }: { value: string; label: string; mono?: boolean; placeholder?: string; onCommit: (next: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const finish = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return (
    <input
      className={`studio-input min-w-0 flex-1 ${mono ? "font-mono" : ""}`}
      aria-label={label}
      placeholder={placeholder}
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

/** The default of a prop: empty = none. Numbers and colors are kept only while they are valid for the type. */
function parseDefault(type: CustomPropType, text: string): CustomPropValue | undefined | "invalid" {
  if (text === "") return undefined;
  if (type === "string" || type === "color") return text;
  if (type === "int" || type === "double") {
    const n = Number(text);
    return Number.isFinite(n) ? n : "invalid";
  }
  return "invalid";
}

function PropRow({ prop, index, onChange, onRemove }: { prop: CustomWidgetProp; index: number; onChange: (next: CustomWidgetProp) => void; onRemove: () => void }) {
  const n = index + 1;
  const withDefault = (next: CustomWidgetProp, value: CustomPropValue | undefined): CustomWidgetProp => {
    const { default: _drop, ...rest } = next;
    void _drop;
    return value === undefined ? rest : { ...rest, default: value };
  };
  return (
    <div className="flex items-center gap-1.5">
      <CommitInput mono value={prop.key} label={`Prop ${n} name`} onCommit={(key) => onChange({ ...prop, key })} />
      <div className="w-32 shrink-0">
        <SimpleSelect
          label={`Prop ${n} type`}
          value={prop.type}
          options={TYPE_OPTIONS}
          // A default of another type is dropped rather than carried over.
          onValueChange={(type) => onChange(withDefault({ ...prop, type: type as CustomPropType }, undefined))}
        />
      </div>
      {prop.type === "widget" ? (
        <span className="w-28 shrink-0 text-[11px] text-[var(--studio-muted)]">one widget</span>
      ) : prop.type === "bool" ? (
        <label className="flex w-28 shrink-0 items-center gap-1.5 text-[11px]">
          <input type="checkbox" aria-label={`Prop ${n} default`} checked={prop.default === true} onChange={(e) => onChange(withDefault(prop, e.target.checked ? true : undefined))} />
          default on
        </label>
      ) : (
        <div className="flex w-28 shrink-0">
          <CommitInput
            mono
            value={prop.default === undefined ? "" : String(prop.default)}
            label={`Prop ${n} default`}
            placeholder={prop.type === "color" ? "#2196F3" : "default"}
            onCommit={(text) => {
              const parsed = parseDefault(prop.type, text);
              if (parsed !== "invalid") onChange(withDefault(prop, parsed));
            }}
          />
        </div>
      )}
      <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0" aria-label={`Remove prop ${n}`} onClick={onRemove}>
        <Trash2 size={12} aria-hidden />
      </button>
    </div>
  );
}

/**
 * Edits one custom widget: its class name, typed props (constructor parameters), imports and the Dart `build` body.
 * Valid edits are saved as you type (one undo step per burst); a draft that would break the file is kept here with the reason.
 */
export function CustomWidgetDialog({ widgetId, open, onClose }: { widgetId: string; open: boolean; onClose: () => void }) {
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const ref = useRef<HTMLDialogElement>(null);
  const def = customWidgetsOf(doc).find((w) => w.id === widgetId);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="custom-widget-title"
      className="m-auto h-[min(720px,94vh)] w-[min(900px,96vw)] rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-0 text-[var(--studio-text)] backdrop:bg-black/60"
      onClose={onClose}
    >
      {open && def && <Editor key={def.id} def={def} run={run} onClose={onClose} />}
    </dialog>
  );
}

function Editor({ def, run, onClose }: { def: CustomWidgetDefinition; run: EditorState["run"]; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [bodyDraft, setBodyDraft] = useState(def.body);
  const [importsDraft, setImportsDraft] = useState((def.imports ?? []).join("\n"));
  const bodyError = functionBodyError(bodyDraft);
  const importList = importsDraft.split("\n").map((l) => l.trim()).filter(Boolean);
  const importError = importList.length > FUNCTION_IMPORT_LIMIT ? `At most ${FUNCTION_IMPORT_LIMIT} imports` : (importList.map(functionImportError).find(Boolean) ?? null);

  const save = (patch: Parameters<typeof updateCustomWidget>[2]) => {
    const result = run((d) => updateCustomWidget(d, def.id, patch));
    setError(result.ok ? null : result.error.message);
  };
  const setProps = (props: CustomWidgetProp[]) => save({ props });
  const nextKey = () => {
    const taken = new Set(def.props.map((p) => p.key));
    for (let i = 1; ; i += 1) if (!taken.has(`prop${i}`)) return `prop${i}`;
  };
  const signature = `class ${def.name} extends StatelessWidget { const ${def.name}({${def.props.map((p) => `this.${p.key}`).join(", ")}}) … }`;
  const unsaved = bodyError !== null || importError !== null;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--studio-border)] px-4 py-2.5">
        <div className="min-w-0">
          <h2 id="custom-widget-title" className="text-sm font-semibold">
            Custom widget <code>{def.name}</code>
          </h2>
          <p className="truncate font-mono text-[11px] text-[var(--studio-muted)]" title={signature}>
            {signature}
          </p>
        </div>
        <button type="button" className="studio-btn studio-icon-btn" aria-label="Close custom widget editor" onClick={onClose}>
          <X size={15} aria-hidden />
        </button>
      </div>

      <div className="grid gap-2 border-b border-[var(--studio-border)] px-4 py-3 text-xs">
        <div className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-[var(--studio-muted)]">Class name</span>
          <CommitInput mono value={def.name} label="Custom widget name" onCommit={(name) => setError(run((d) => renameCustomWidget(d, def.id, name)).ok ? null : "That name is not allowed here: use UpperCamelCase, not a Flutter widget or another custom widget or component.")} />
        </div>
        <div className="flex items-start gap-2">
          <span className="w-16 shrink-0 pt-1.5 text-[var(--studio-muted)]">Props</span>
          <div className="grid min-w-0 flex-1 gap-1.5">
            {def.props.length === 0 && <p className="text-[var(--studio-muted)]">No props yet. Each one becomes a constructor parameter and a field you can read in the body.</p>}
            {def.props.map((p, i) => (
              <PropRow key={i} prop={p} index={i} onChange={(next) => setProps(def.props.map((q, j) => (j === i ? next : q)))} onRemove={() => setProps(def.props.filter((_, j) => j !== i))} />
            ))}
            {def.props.length < CUSTOM_WIDGET_PROP_LIMIT && (
              <button type="button" className="studio-btn studio-btn-border justify-self-start" aria-label="Add prop" onClick={() => setProps([...def.props, { key: nextKey(), type: "string" }])}>
                <Plus size={12} aria-hidden /> Add prop
              </button>
            )}
          </div>
        </div>
        {error && (
          <p role="alert" style={{ color: "var(--studio-danger)" }}>
            {error}
          </p>
        )}
      </div>

      <div className="min-h-0 flex-1 border-b border-[var(--studio-border)]">
        <BodyEditor
          value={bodyDraft}
          label="Widget build body (Dart)"
          onChange={(v) => {
            setBodyDraft(v);
            if (functionBodyError(v) === null) save({ body: v });
          }}
        />
      </div>
      <div className="grid gap-2 p-3">
        <div className="grid grid-cols-[1fr_auto] items-start gap-3">
          <div className="grid gap-1">
            <label htmlFor="custom-widget-imports" className="text-xs text-[var(--studio-muted)]">
              Imports, one per line (<code>package:intl/intl.dart</code>). Packages are added to the pubspec. Props are readable by name in the body; it must <code>return</code> a widget.
            </label>
            <textarea
              id="custom-widget-imports"
              rows={2}
              spellCheck={false}
              className="studio-input font-mono text-xs"
              value={importsDraft}
              onChange={(e) => {
                setImportsDraft(e.target.value);
                const list = e.target.value.split("\n").map((l) => l.trim()).filter(Boolean);
                if (list.length <= FUNCTION_IMPORT_LIMIT && list.every((u) => functionImportError(u) === null)) save({ imports: list });
              }}
            />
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
            Saved. The studio only checks that brackets and strings are balanced; Run shows real Dart errors.
          </p>
        )}
      </div>
    </div>
  );
}
