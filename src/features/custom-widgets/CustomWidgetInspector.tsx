"use client";

import { Code2, Pencil, Plus, RotateCcw, TriangleAlert } from "lucide-react";
import { SimpleSelect } from "@/components/ui/select";
import { useState } from "react";
import { addSlotContent, setCustomWidgetValue } from "@/core/commands";
import { customNodeValue, customSlotBlocks, getCustomWidget, hexColorSchema, type CustomPropValue, type CustomWidgetProp, type ProjectDocument, type WidgetNode } from "@/core/document";
import { runInline } from "@/features/editor/actions";
import { useEditorStore } from "@/features/editor/store";
import { EmptyState, PanelHeader } from "@/shared/ui";
import { NodeRuleScope, VisibilitySection } from "@/features/inspector/ConditionsSection";
import { ControlField } from "@/features/inspector/control-field";
import { useRuleRow } from "@/features/inspector/rules-ui";
import { CustomWidgetDialog } from "./CustomWidgetDialog";

type CustomNode = Extract<WidgetNode, { type: "CustomWidget" }>;

/** A text-like prop edited as a draft and saved on blur/Enter, only when it is valid for the prop's type. */
function DraftField({ node, prop }: { node: CustomNode; prop: CustomWidgetProp }) {
  const [draft, setDraft] = useState<string | null>(null);
  const value = customNodeValue(node, prop);
  const parse = (text: string): CustomPropValue | "invalid" => {
    if (prop.type === "string") return text;
    if (prop.type === "color") return hexColorSchema.safeParse(text).success ? text : "invalid";
    const n = Number(text);
    return text.trim() !== "" && Number.isFinite(n) && (prop.type === "double" || Number.isInteger(n)) ? n : "invalid";
  };
  const invalid = draft !== null && parse(draft) === "invalid";
  const finish = () => {
    if (draft !== null) {
      const parsed = parse(draft);
      if (parsed !== "invalid") void runInline((d) => setCustomWidgetValue(d, node.id, prop.key, parsed));
    }
    setDraft(null);
  };
  return (
    <div className="flex items-center gap-1.5">
      {prop.type === "color" && (
        <input
          type="color"
          className="h-6 w-7 shrink-0 cursor-pointer rounded border border-[var(--studio-border)] bg-transparent p-0"
          aria-label={`${prop.label ?? prop.key} picker`}
          value={/^#[0-9a-fA-F]{6}$/.test(String(value)) ? String(value) : "#000000"}
          onChange={(e) => void runInline((d) => setCustomWidgetValue(d, node.id, prop.key, e.target.value.toUpperCase()))}
        />
      )}
      <input
        className="studio-input min-w-0 flex-1"
        aria-label={prop.label ?? prop.key}
        aria-invalid={invalid ? true : undefined}
        inputMode={prop.type === "int" || prop.type === "double" ? "decimal" : undefined}
        value={draft ?? String(value ?? "")}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={finish}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setDraft(null);
        }}
      />
    </div>
  );
}

function PropEditor({ doc, node, prop }: { doc: ProjectDocument; node: CustomNode; prop: CustomWidgetProp }) {
  const own = prop.key in node.props.values;
  const label = prop.label ?? prop.key;
  const rules = useRuleRow(prop.key, label);
  return (
    <div className="grid gap-1 py-1">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs text-[var(--studio-muted)]" htmlFor={`cw-${node.id}-${prop.key}`}>
          {label} <span className="font-mono text-[10px] opacity-70">{prop.type}</span>
        </label>
        <span className="flex items-center gap-1">
          {prop.nullable && (
            <button
              type="button"
              className="studio-btn studio-btn-border h-5 px-1.5 text-[10px]"
              aria-label={`Use null for ${label}`}
              aria-pressed={customNodeValue(node, prop) === null}
              onClick={() => void runInline((d) => setCustomWidgetValue(d, node.id, prop.key, customNodeValue(node, prop) === null ? undefined : null))}
            >
              null
            </button>
          )}
          {own && (
            <button type="button" className="studio-btn studio-icon-btn h-5 w-5" aria-label={`Reset ${label}`} title="Back to the default" onClick={() => void runInline((d) => setCustomWidgetValue(d, node.id, prop.key, undefined))}>
              <RotateCcw size={11} aria-hidden />
            </button>
          )}
          {rules.button}
        </span>
      </div>
      {customNodeValue(node, prop) === null ? (
        <span className="self-center font-mono text-xs text-[var(--studio-muted)]">No value (null)</span>
      ) : prop.type === "action" ? (
        <ControlField
          id={`cw-${node.id}-${prop.key}`}
          label={label}
          control={{ kind: "action", allow: "any" }}
          value={customNodeValue(node, prop)}
          theme={doc.theme}
          path={prop.key}
          onCommit={(value) => {
            void runInline((d) => setCustomWidgetValue(d, node.id, prop.key, value as CustomPropValue | undefined));
            return null;
          }}
        />
      ) : prop.type === "bool" ? (
        <label className="flex items-center gap-2 text-xs">
          <input
            id={`cw-${node.id}-${prop.key}`}
            type="checkbox"
            aria-label={label}
            checked={customNodeValue(node, prop) === true}
            onChange={(e) => void runInline((d) => setCustomWidgetValue(d, node.id, prop.key, e.target.checked))}
          />
          {customNodeValue(node, prop) === true ? "On" : "Off"}
        </label>
      ) : prop.type === "asset" ? (
        <ControlField
          id={`cw-${node.id}-${prop.key}`}
          label={label}
          control={{ kind: "asset" }}
          value={customNodeValue(node, prop)}
          theme={doc.theme}
          onCommit={(value) => {
            void runInline((d) => setCustomWidgetValue(d, node.id, prop.key, value as CustomPropValue | undefined));
            return null;
          }}
        />
      ) : prop.type === "select" ? (
        <SimpleSelect
          label={label}
          value={typeof customNodeValue(node, prop) === "string" ? String(customNodeValue(node, prop)) : undefined}
          placeholder="Use the default"
          options={(prop.options ?? []).map((o) => ({ value: o.value, label: o.label ?? o.value }))}
          onValueChange={(value) => void runInline((d) => setCustomWidgetValue(d, node.id, prop.key, value))}
        />
      ) : (
        <DraftField node={node} prop={prop} />
      )}
      {rules.panel}
    </div>
  );
}

/** Inspector of a custom widget instance: its props, and the slot rows of its widget props. */
export function CustomWidgetInspector({ doc, node }: { doc: ProjectDocument; node: CustomNode }) {
  const def = getCustomWidget(doc, node.props.widgetId);
  const select = useEditorStore((s) => s.select);
  const [editing, setEditing] = useState(false);
  if (!def) {
    return (
      <div className="flex h-full flex-col">
        <PanelHeader title="Inspector" />
        <EmptyState icon={TriangleAlert} title="Missing custom widget">
          The definition of this widget no longer exists, so the instance cannot be shown.
        </EmptyState>
      </div>
    );
  }
  const values = def.props.filter((p) => p.type !== "widget");
  const slots = def.props.filter((p) => p.type === "widget");
  return (
    <NodeRuleScope node={node} theme={doc.theme}>
    <div className="flex h-full flex-col">
      <PanelHeader title="Inspector">
        <button type="button" className="studio-btn studio-btn-border" onClick={() => setEditing(true)}>
          <Pencil size={13} aria-hidden /> Edit widget
        </button>
      </PanelHeader>
      <div className="border-b border-[var(--studio-border)] px-3 py-2">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold">
          <Code2 size={14} className="text-[var(--studio-accent)]" aria-hidden />
          {node.editor?.name ?? def.name}
        </p>
        <p className="text-[11px] text-[var(--studio-muted)]">Custom widget {def.name} · {node.id}</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        <VisibilitySection node={node} />
        {values.length > 0 && (
          <section aria-label="Props" className="border-b border-[var(--studio-border)] py-2">
            <h3 className="studio-section-title mb-1">Props</h3>
            {values.map((p) => (
              <PropEditor key={p.key} doc={doc} node={node} prop={p} />
            ))}
          </section>
        )}
        {slots.length > 0 && (
          <section aria-label="Content" className="py-2">
            <h3 className="studio-section-title mb-1">Content</h3>
            {slots.map((p) => {
              const block = customSlotBlocks(node).find((b) => b.props.slot === p.key);
              const count = block?.children.length ?? 0;
              return (
                <div key={p.key} className="flex items-center justify-between gap-2 py-0.5 text-xs">
                  <span className="min-w-0 truncate">
                    <b>{p.label ?? p.key}</b> <span className="text-[var(--studio-muted)]">· {count === 0 ? "empty" : "1 widget"}</span>
                  </span>
                  {block ? (
                    <button type="button" className="studio-btn studio-btn-border h-6" aria-label={`Open ${p.key} content`} onClick={() => select(block.id)}>
                      Open
                    </button>
                  ) : (
                    <button type="button" className="studio-btn studio-btn-border h-6" aria-label={`Add ${p.key} content`} onClick={() => void runInline((d) => addSlotContent(d, node.id, p.key))}>
                      <Plus size={12} aria-hidden /> Add
                    </button>
                  )}
                </div>
              );
            })}
            <p className="mt-1 text-[11px] leading-snug text-[var(--studio-muted)]">Drop one widget onto a slot row in Layers (or the slot box on the canvas).</p>
          </section>
        )}
        {values.length === 0 && slots.length === 0 && <p className="py-3 text-xs text-[var(--studio-muted)]">This widget has no props. Edit it to add some.</p>}
      </div>
      {editing && <CustomWidgetDialog widgetId={def.id} open onClose={() => setEditing(false)} />}
    </div>
    </NodeRuleScope>
  );
}
