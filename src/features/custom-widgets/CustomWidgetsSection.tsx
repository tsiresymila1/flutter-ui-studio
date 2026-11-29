"use client";

import { Code2, Download, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { addCustomWidget, countCustomInstances, deleteCustomWidget, updateCustomWidget } from "@/core/commands";
import { WIDGET_TEMPLATES, customWidgetsOf, parseWidgetLibrary, serializeWidgetLibrary, templateDefinition } from "@/core/document";
import { downloadTextFile } from "@/shared/download";
import { addCustomWidgetInstance } from "@/features/editor/actions";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { useSubjectDrag } from "@/features/widget-library/drag-source";
import { CustomWidgetDialog } from "./CustomWidgetDialog";

/** Widgets written in Dart: placed like built-in ones (click Insert or drag a row), edited in a dialog. */
export function CustomWidgetsSection() {
  const doc = useEditorStore(selectDoc);
  const run = useEditorStore((s) => s.run);
  const [editing, setEditing] = useState<string | null>(null);
  const libraryFile = useRef<HTMLInputElement>(null);
  const importLibrary = async (file: File | undefined) => {
    if (!file) return;
    const parsed = parseWidgetLibrary(await file.text());
    if (!parsed.ok) {
      useEditorStore.getState().notify("error", `Widget library: ${parsed.error}`);
      return;
    }
    let count = 0;
    for (const widget of parsed.widgets) {
      const taken = new Set([...customWidgetsOf(useEditorStore.getState().history.present).map((w) => w.name.toLowerCase()), ...useEditorStore.getState().history.present.components.map((c) => c.name.toLowerCase())]);
      const name = taken.has(widget.name.toLowerCase()) ? `${widget.name}${++count}` : widget.name;
      const result = run((d) => addCustomWidget(d, { name, props: widget.props, body: widget.body }));
      if (result.ok) {
        const created = customWidgetsOf(useEditorStore.getState().history.present).find((w) => w.name === name);
        if (created && (widget.imports?.length || widget.doc)) run((d) => updateCustomWidget(d, created.id, { imports: widget.imports, doc: widget.doc }));
      }
    }
    useEditorStore.getState().notify("info", `Imported ${parsed.widgets.length} widget${parsed.widgets.length === 1 ? "" : "s"}.`);
  };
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
  const install = (title: string, make: () => Omit<import("@/core/document").CustomWidgetDefinition, "id" | "name">) => {
    const taken = new Set([...widgets.map((w) => w.name.toLowerCase()), ...doc.components.map((c) => c.name.toLowerCase())]);
    const base = title.split(/\s+/).map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : "")).join("").replace(/[^A-Za-z0-9]/g, "");
    let name = base;
    for (let i = 2; taken.has(name.toLowerCase()); i += 1) name = `${base}${i}`;
    const result = run((d) => addCustomWidget(d, { name, ...make() }));
    if (!result.ok) return;
    const created = customWidgetsOf(useEditorStore.getState().history.present).find((w) => w.name === name);
    if (!created) return;
    const def = make();
    if (def.imports?.length) run((d) => updateCustomWidget(d, created.id, { imports: def.imports }));
    setEditing(created.id);
  };

  return (
    <section aria-label="Custom widgets" className="mt-5 border-t border-[var(--studio-border)] pt-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="studio-section-title">Custom widgets</h3>
        <div className="flex items-center gap-1">
          <input ref={libraryFile} type="file" accept=".json,application/json" className="hidden" aria-label="Widget library file" onChange={(e) => { void importLibrary(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label="Import widget library" title="Import a widget library JSON" onClick={() => libraryFile.current?.click()}><Upload size={12} aria-hidden /></button>
          <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label="Export widget library" title="Export a widget library JSON" onClick={() => downloadTextFile(serializeWidgetLibrary(doc), "widget-library.json", "application/json")}><Download size={12} aria-hidden /></button>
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
      </div>
      <div className="mb-2 grid gap-1" aria-label="Widget templates">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">Templates</span>
        {WIDGET_TEMPLATES.map((template) => (
          <div key={template.id} className="flex items-center gap-1 rounded border border-[var(--studio-border)] px-2 py-1">
            <div className="min-w-0 flex-1">
              <div className="text-xs">{template.title}{template.package ? <code className="ml-1 text-[10px] text-[var(--studio-muted)]">{template.package}</code> : null}</div>
              <p className="truncate text-[10px] text-[var(--studio-muted)]" title={template.description}>{template.description}</p>
            </div>
            <button type="button" className="studio-btn studio-btn-border h-6 shrink-0 px-1.5" aria-label={`Add ${template.title} template`} onClick={() => install(template.title, () => templateDefinition(template))}>
              Add
            </button>
          </div>
        ))}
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
