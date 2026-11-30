"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { BREAKPOINTS, breakpointLabel, type Breakpoint, type PropertyDescriptor, type WidgetNode } from "@/core/document";
import { clearResponsive, setResponsiveHidden, setResponsiveOverride } from "@/core/commands";
import { runInline } from "@/features/editor/actions";
import { ControlField } from "./control-field";
import { ClearButton, useFieldId } from "./controls";
import { SimpleSelect } from "@/components/ui/select";
import { getWidgetDefinition } from "@/core/document/registry";
import type { WidgetType } from "@/core/document/props";
import { useEditorStore, selectDoc } from "@/features/editor/store";

/**
 * Responsive layouts for a widget: visibility per breakpoint plus tablet/desktop prop overrides.
 * The widget's own props are the mobile values; a breakpoint overrides any of its property paths.
 */
export function ResponsiveSection({ node }: { node: WidgetNode }) {
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<"tablet" | "desktop">("tablet");
  const doc = useEditorStore(selectDoc);
  const theme = doc.theme;
  const def = getWidgetDefinition(node.type as WidgetType);
  const overrides = node.responsive?.[editing] ?? {};
  const overridden = new Set(Object.keys(overrides));
  const available = def.properties.filter((p: PropertyDescriptor) => !overridden.has(p.path));
  const commit = (command: Parameters<typeof runInline>[0]) => setError(runInline(command));

  const visibilityRow = (bp: Breakpoint) => {
    const hidden = Boolean(node.responsive?.hiddenOn?.includes(bp));
    return (
      <label key={bp} className="flex items-center justify-between gap-2 py-1 text-xs">
        <span>{breakpointLabel(bp)}</span>
        <input
          type="checkbox"
          aria-label={`Visible on ${breakpointLabel(bp)}`}
          checked={!hidden}
          onChange={(e) => commit((d) => setResponsiveHidden(d, node.id, bp, !e.target.checked))}
        />
      </label>
    );
  };

  return (
    <section aria-label="Responsive layout" className="border-b border-[var(--studio-border)] py-2">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">Responsive layout</p>
      <div className="grid grid-cols-3 gap-2">{BREAKPOINTS.map((b) => visibilityRow(b.id))}</div>

      <div className="mt-2 flex items-center gap-2">
        <span className="text-[10px] uppercase tracking-wide text-[var(--studio-muted)]">Overrides</span>
        <div className="w-32">
          <SimpleSelect
            label="Breakpoint"
            value={editing}
            options={[
              { value: "tablet", label: "Tablet" },
              { value: "desktop", label: "Desktop" },
            ]}
            onValueChange={(v) => setEditing(v as "tablet" | "desktop")}
          />
        </div>
      </div>

      {Object.keys(overrides).length === 0 && <p className="mt-1 text-[11px] text-[var(--studio-muted)]">No {editing} overrides: this breakpoint uses the widget&apos;s own values.</p>}

      <div className="mt-1 grid gap-1">
        {Object.entries(overrides).map(([path, value]) => {
          const descriptor = def.properties.find((p: PropertyDescriptor) => p.path === path);
          return (
            <div key={path} className="flex items-end gap-1">
              <OverrideField descriptor={descriptor} label={descriptor?.label ?? path} path={path} node={node} bp={editing} value={value} theme={theme} />
              <ClearButton
                label={`Remove ${editing} override of ${descriptor?.label ?? path}`}
                onClick={() => commit((d) => setResponsiveOverride(d, node.id, editing, path, undefined))}
              />
            </div>
          );
        })}
      </div>

      {available.length > 0 && (
        <div className="mt-2 flex items-center gap-2">
          <Plus size={12} aria-hidden className="text-[var(--studio-muted)]" />
          <div className="flex-1">
            <SimpleSelect
              label={`Add ${editing} override`}
              value=""
              placeholder="Add a property override…"
              options={available.map((p: PropertyDescriptor) => ({ value: p.path, label: p.label }))}
              onValueChange={(path) => {
                const descriptor = def.properties.find((p: PropertyDescriptor) => p.path === path);
                const initial = descriptor?.initial ?? (descriptor ? safeInitial(node, descriptor) : undefined);
                commit((d) => setResponsiveOverride(d, node.id, editing, path, initial));
              }}
            />
          </div>
        </div>
      )}

      <div className="mt-2 flex items-center justify-between">
        {node.responsive && (
          <button
            type="button"
            className="studio-btn studio-btn-border h-6 px-2 text-[10px]"
            onClick={() => commit((d) => clearResponsive(d, node.id))}
          >
            <Trash2 size={11} aria-hidden /> Clear responsive
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-1 text-[10px] text-red-500">{error}</p>}
    </section>
  );
}

/** The current value of a property (the base a new override starts from). */
function safeInitial(node: WidgetNode, descriptor: PropertyDescriptor): unknown {
  if (descriptor.initial !== undefined) return descriptor.initial;
  const parts = descriptor.path.split(".");
  let value: unknown = (node as { props: Record<string, unknown> }).props;
  for (const part of parts) value = (value as Record<string, unknown> | undefined)?.[part];
  return value;
}

/** One override row: the same control the property has in the main inspector, writing into the breakpoint bag. */
function OverrideField({ descriptor, label, path, node, bp, value, theme }: { descriptor: PropertyDescriptor | undefined; label: string; path: string; node: WidgetNode; bp: "tablet" | "desktop"; value: unknown; theme: Parameters<typeof ControlField>[0]["theme"] }) {
  const id = useFieldId();
  if (!descriptor) return <p className="text-[10px] text-[var(--studio-muted)]">{path}: unknown property</p>;
  return (
    <ControlField
      id={id}
      label={`${breakpointLabel(bp)} · ${label}`}
      control={descriptor.control}
      value={value}
      theme={theme}
      path={path}
      onCommit={(next) => runInline((d) => setResponsiveOverride(d, node.id, bp, path, next))}
    />
  );
}
