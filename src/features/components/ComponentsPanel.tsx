"use client";

import { Component, Pencil, Plus, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import {
  addComponentVariant,
  createComponentFromNode,
  deleteComponent,
  deleteComponentVariant,
  setVariantValue,
  updateComponentVariant,
  renameComponent,
  unexposeComponentProp,
  updateComponentParam,
} from "@/core/commands";
import {
  getWidgetDefinition,
  listInstances,
  locateNodeInProject,
  resolveExposure,
  type ComponentDefinition,
  type ProjectDocument,
  type WidgetType,
} from "@/core/document";
import { addInstance, runInline } from "@/features/editor/actions";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { ClearButton, TextControl } from "@/features/inspector/controls";
import { ControlField } from "@/features/inspector/control-field";
import { useSubjectDrag } from "@/features/widget-library/drag-source";
import { EmptyState, PanelHeader } from "@/shared/ui";
import { CustomWidgetsSection } from "@/features/custom-widgets/CustomWidgetsSection";

/** Why the current selection cannot become a component, or `null` when it can. */
export function createComponentBlocker(doc: ProjectDocument, selectedId: string | null): string | null {
  if (!selectedId) return "Select a widget on the canvas or in Layers first.";
  const loc = locateNodeInProject(doc, selectedId);
  if (!loc) return "Select a widget on the canvas or in Layers first.";
  if (!loc.parent) return "A root widget cannot become a component. Select a widget inside it.";
  if (loc.node.type === "Unsupported") return "Unsupported widgets cannot become components.";
  const { allowedParents } = getWidgetDefinition(loc.node.type as WidgetType);
  if (allowedParents) return `${loc.node.type} only works inside ${allowedParents.join(" or ")}. Wrap it first.`;
  return null;
}

export function ComponentsPanel() {
  const doc = useEditorStore(selectDoc);
  const selectedId = useEditorStore((s) => s.selectedNodeId);
  const activeComponentId = useEditorStore((s) => s.activeComponentId);
  const setActiveComponent = useEditorStore((s) => s.setActiveComponent);
  const run = useEditorStore((s) => s.run);
  const [renaming, setRenaming] = useState<string | null>(null);
  /* Drag a component row onto the canvas or the Layers tree to insert an instance of it. */
  const drag = useSubjectDrag("component-instance", (target) => {
    if (!(target instanceof Element) || target.closest("input")) return null;
    const componentId = target.closest("[data-component-id]")?.getAttribute("data-component-id");
    return componentId ? { kind: "component", componentId } : null;
  });

  const blocker = useMemo(() => createComponentBlocker(doc, selectedId), [doc, selectedId]);
  const active = activeComponentId ? doc.components.find((c) => c.id === activeComponentId) : undefined;

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Components">
        <button
          type="button"
          className="studio-btn studio-btn-border"
          disabled={blocker !== null}
          title={blocker ?? "Turn the selected widget into a reusable component"}
          onClick={() => selectedId && run((d) => createComponentFromNode(d, selectedId))}
        >
          <Plus size={13} aria-hidden /> From selection
        </button>
      </PanelHeader>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {doc.components.length === 0 ? (
          <div className="h-44">
            <EmptyState icon={Component} title="No components yet">
              Select a widget, then choose “From selection” to make it reusable. Expose properties to make it configurable.
            </EmptyState>
          </div>
        ) : (
          <ul {...drag} aria-label="Components" className="grid gap-1" style={{ touchAction: "none" }}>
            {doc.components.map((c) => {
              const uses = listInstances(doc, c.id).length;
              const isActive = c.id === activeComponentId;
              return (
                <li key={c.id}>
                  <div
                    data-component-id={c.id}
                    className="group flex items-center gap-2 rounded-md border px-2 py-1.5"
                    style={{ borderColor: isActive ? "var(--studio-accent)" : "var(--studio-border)", background: isActive ? "var(--studio-accent-soft)" : undefined }}
                  >
                    <Component size={14} className="shrink-0 text-[var(--studio-accent)]" aria-hidden />
                    {renaming === c.id ? (
                      <input
                        autoFocus
                        className="studio-input h-6 flex-1"
                        aria-label={`Rename component ${c.name}`}
                        defaultValue={c.name}
                        onBlur={(e) => {
                          run((d) => renameComponent(d, c.id, e.target.value));
                          setRenaming(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                          if (e.key === "Escape") setRenaming(null);
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        className="min-w-0 flex-1 truncate text-left text-xs font-medium"
                        aria-current={isActive ? "true" : undefined}
                        title="Click to edit the definition, double-click to rename"
                        onClick={() => setActiveComponent(c.id)}
                        onDoubleClick={() => setRenaming(c.id)}
                      >
                        {c.name}
                        <span className="ml-2 font-normal text-[var(--studio-muted)]">
                          {uses} use{uses === 1 ? "" : "s"} · {c.exposedProps.length} param{c.exposedProps.length === 1 ? "" : "s"}
                        </span>
                      </button>
                    )}
                    <span className="flex shrink-0 items-center opacity-70 group-hover:opacity-100 focus-within:opacity-100">
                      <RowButton label={`Insert ${c.name}`} icon={Plus} onClick={() => addInstance(c.id)} />
                      <RowButton label={`Edit ${c.name}`} icon={Pencil} onClick={() => setActiveComponent(c.id)} />
                      <RowButton label={`Delete ${c.name}`} icon={Trash2} onClick={() => run((d) => deleteComponent(d, c.id))} />
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {active && <ParametersSection component={active} />}
        {active && <VariantsSection component={active} />}
        <CustomWidgetsSection />
      </div>
    </div>
  );
}

function RowButton({ label, icon: Icon, onClick }: { label: string; icon: typeof Plus; onClick: () => void }) {
  return (
    <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={label} title={label} onClick={onClick}>
      <Icon size={13} aria-hidden />
    </button>
  );
}

function ParametersSection({ component }: { component: ComponentDefinition }) {
  const params = component.exposedProps;
  return (
    <section aria-label={`Parameters of ${component.name}`} className="mt-4 border-t border-[var(--studio-border)] pt-3">
      <h3 className="studio-section-title mb-1">Parameters of {component.name}</h3>
      <p className="mb-2 text-[11px] leading-relaxed text-[var(--studio-muted)]">
        Parameters become constructor arguments of the exported Dart widget. Select a widget in this component and press the ◆ button next to a property to expose it.
      </p>
      {params.length === 0 ? (
        <p className="text-xs text-[var(--studio-muted)]">No parameters yet.</p>
      ) : (
        <ul className="grid gap-2">
          {params.map((p, index) => {
            const res = resolveExposure(component, p);
            const where = res.ok ? `${res.node.editor?.name ?? res.node.type} › ${res.descriptor.label}` : res.message;
            return (
              // Index key: the Dart name is editable, and a changing key would remount (and unfocus) the input mid-typing.
              <li key={index} className="grid gap-1 rounded-md border border-[var(--studio-border)] p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] text-[var(--studio-muted)]" style={res.ok ? undefined : { color: "var(--studio-danger)" }}>
                    {where}
                  </span>
                  <button
                    type="button"
                    className="studio-btn studio-icon-btn h-6 w-6 text-[var(--studio-muted)]"
                    aria-label={`Remove parameter ${p.label}`}
                    title={`Remove parameter ${p.label}`}
                    onClick={() => runInline((d) => unexposeComponentProp(d, component.id, p.key))}
                  >
                    <X size={12} aria-hidden />
                  </button>
                </div>
                <div className="grid grid-cols-[48px_1fr] items-start gap-x-2 gap-y-1">
                  <span className="pt-1.5 text-[11px] text-[var(--studio-muted)]">Label</span>
                  <TextControl
                    id={`param-label-${p.key}`}
                    label={`Parameter label ${p.key}`}
                    value={p.label}
                    onCommit={(v) => runInline((d) => updateComponentParam(d, component.id, p.key, { label: String(v) }))}
                  />
                  <span className="pt-1.5 text-[11px] text-[var(--studio-muted)]">Dart</span>
                  <TextControl
                    id={`param-key-${p.key}`}
                    label={`Parameter name ${p.key}`}
                    value={p.key}
                    onCommit={(v) => runInline((d) => updateComponentParam(d, component.id, p.key, { key: String(v) }))}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function VariantsSection({ component }: { component: ComponentDefinition }) {
  const theme = useEditorStore(selectDoc).theme;
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const variants = component.variants ?? [];
  const add = () => {
    const err = runInline((d) => addComponentVariant(d, component.id, name));
    setError(err);
    if (!err) setName("");
  };
  return (
    <section aria-label={`Variants of ${component.name}`} className="mt-4 border-t border-[var(--studio-border)] pt-3">
      <h3 className="studio-section-title mb-1">Variants of {component.name}</h3>
      <p className="mb-2 text-[11px] leading-relaxed text-[var(--studio-muted)]">
        A variant is a named preset of parameter values (for example “Danger” or “Compact”). It exports as a named constructor, e.g. <code>{component.name.replace(/\s+/g, "")}.danger()</code>. Set only what differs from the default.
      </p>
      <div className="mb-2 flex gap-1.5">
        <input
          className="studio-input flex-1"
          aria-label="New variant name"
          placeholder="Variant name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <button type="button" className="studio-btn studio-btn-border" aria-label="Add variant" onClick={add} disabled={name.trim() === ""}>
          <Plus size={13} aria-hidden /> Add
        </button>
      </div>
      {error && (
        <p role="alert" className="mb-2 text-[11px] text-[var(--studio-danger)]">
          {error}
        </p>
      )}
      <ul className="grid gap-2">
        {variants.map((variant) => (
          <li key={variant.key} className="grid gap-1.5 rounded-md border border-[var(--studio-border)] p-2">
            <div className="flex items-center gap-1.5">
              <TextControl id={`variant-name-${variant.key}`} label={`Variant name ${variant.key}`} value={variant.name} onCommit={(v) => runInline((d) => updateComponentVariant(d, component.id, variant.key, { name: String(v) }))} />
              <button
                type="button"
                className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]"
                aria-label={`Delete variant ${variant.name}`}
                title={`Delete variant ${variant.name}`}
                onClick={() => void runInline((d) => deleteComponentVariant(d, component.id, variant.key))}
              >
                <Trash2 size={12} aria-hidden />
              </button>
            </div>
            <div className="grid grid-cols-[48px_1fr] items-start gap-x-2">
              <span className="pt-1.5 text-[11px] text-[var(--studio-muted)]">Dart</span>
              <TextControl id={`variant-key-${variant.key}`} label={`Variant constructor ${variant.key}`} value={variant.key} onCommit={(v) => runInline((d) => updateComponentVariant(d, component.id, variant.key, { key: String(v) }))} />
            </div>
            {component.exposedProps.length === 0 ? (
              <p className="text-[11px] text-[var(--studio-muted)]">Expose some parameters first; a variant sets their values.</p>
            ) : (
              component.exposedProps.map((exposed) => {
                const res = resolveExposure(component, exposed);
                if (!res.ok) return null;
                const isSet = exposed.key in variant.values;
                const id = `variant-${variant.key}-${exposed.key}`;
                return (
                  <div key={exposed.key} className="grid grid-cols-[84px_1fr] items-start gap-x-2 gap-y-1">
                    <span className="pt-1.5 text-[11px] text-[var(--studio-muted)]">{exposed.label}</span>
                    <div className="flex min-w-0 items-start gap-1">
                      <div className="min-w-0 flex-1">
                        {isSet ? (
                          <ControlField
                            id={id}
                            label={`${variant.name} ${exposed.label}`}
                            control={res.descriptor.control}
                            value={variant.values[exposed.key]}
                            theme={theme}
                            onCommit={(v) => runInline((d) => setVariantValue(d, component.id, variant.key, exposed.key, v))}
                          />
                        ) : (
                          <button
                            type="button"
                            className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]"
                            aria-label={`Set ${exposed.label} for ${variant.name}`}
                            onClick={() => void runInline((d) => setVariantValue(d, component.id, variant.key, exposed.key, structuredClone(res.current)))}
                          >
                            + Set {exposed.label.toLowerCase()}
                          </button>
                        )}
                      </div>
                      {isSet && <ClearButton label={`Clear ${exposed.label} for ${variant.name}`} onClick={() => void runInline((d) => setVariantValue(d, component.id, variant.key, exposed.key, undefined))} />}
                    </div>
                  </div>
                );
              })
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
