"use client";

import { Code2, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { addCustomWidget, countCustomInstances, deleteCustomWidget } from "@/core/commands";
import { customWidgetsOf } from "@/core/document";
import { addCustomWidgetInstance } from "@/features/editor/actions";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { useSubjectDrag } from "@/features/widget-library/drag-source";
import { CustomWidgetDialog } from "./CustomWidgetDialog";

/** Widgets written in Dart: placed like built-in ones (click Insert or drag a row), edited in a dialog. */
export function CustomWidgetsSection() {
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const [editing, setEditing] = useState<string | null>(null);
  const widgets = customWidgetsOf(doc);
  const drag = useSubjectDrag("custom-widget-instance", (target) => {
    if (!(target instanceof Element) || target.closest("input")) return null;
    const widgetId = target.closest("[data-custom-widget-id]")?.getAttribute("data-custom-widget-id");
    return widgetId ? { kind: "customWidget", widgetId } : null;
  });
  const nextName = () => {
    const taken = new Set([...widgets.map((w) => w.name.toLowerCase()), ...doc.components.map((c) => c.name.toLowerCase())]);
    for (let i = 1; ; i += 1) if (!taken.has(`customwidget${i}`)) return `CustomWidget${i}`;
  };

  return (
    <section aria-label="Custom widgets" className="mt-5 border-t border-[var(--studio-border)] pt-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="studio-section-title">Custom widgets</h3>
        <button
          type="button"
          className="studio-btn studio-btn-border"
          aria-label="Add custom widget"
          onClick={() => {
            const name = nextName();
            const result = run((d) => addCustomWidget(d, { name }));
            if (result.ok) setEditing(customWidgetsOf(useEditorStore.getState().history.present).find((w) => w.name === name)?.id ?? null);
          }}
        >
          <Plus size={13} aria-hidden /> Add
        </button>
      </div>
      {widgets.length === 0 ? (
        <p className="text-xs leading-relaxed text-[var(--studio-muted)]">
          Write a widget in Dart with typed props (text, numbers, yes/no, colors and widget slots). It is placed on the canvas as a named box and exported to <code>lib/shared/widgets/custom/</code>.
        </p>
      ) : (
        <ul {...drag} aria-label="Custom widget list" className="grid gap-1" style={{ touchAction: "none" }}>
          {widgets.map((w) => {
            const uses = countCustomInstances(doc, w.id);
            return (
              <li key={w.id}>
                <div data-custom-widget-id={w.id} className="group flex items-center gap-2 rounded-md border border-[var(--studio-border)] px-2 py-1.5">
                  <Code2 size={14} className="shrink-0 text-[var(--studio-accent)]" aria-hidden />
                  <button type="button" className="min-w-0 flex-1 truncate text-left text-xs font-medium" onClick={() => setEditing(w.id)} title="Edit the widget">
                    {w.name}
                    <span className="ml-2 font-normal text-[var(--studio-muted)]">
                      {uses} use{uses === 1 ? "" : "s"} · {w.props.length} prop{w.props.length === 1 ? "" : "s"}
                    </span>
                  </button>
                  <span className="flex shrink-0 items-center opacity-70 group-hover:opacity-100 focus-within:opacity-100">
                    <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={`Insert ${w.name}`} title="Insert" onClick={() => addCustomWidgetInstance(w.id)}>
                      <Plus size={12} aria-hidden />
                    </button>
                    <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={`Edit ${w.name}`} title="Edit" onClick={() => setEditing(w.id)}>
                      <Pencil size={12} aria-hidden />
                    </button>
                    <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={`Delete ${w.name}`} title="Delete" onClick={() => void run((d) => deleteCustomWidget(d, w.id))}>
                      <Trash2 size={12} aria-hidden />
                    </button>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {editing && <CustomWidgetDialog widgetId={editing} open onClose={() => setEditing(null)} />}
    </section>
  );
}
