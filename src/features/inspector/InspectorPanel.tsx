"use client";

import { Component, Diamond, LayoutPanelTop, Pencil, RotateCcw, TriangleAlert, Unlink } from "lucide-react";
import {
  baseParamValue,
  exposablePropError,
  findNode,
  getComponent,
  getWidgetDefinition,
  isExposableControl,
  locateNodeInProject,
  resolveExposure,
  slotCandidateError,
  slotTarget,
  variablesOf,
  type ExposedProp,
  type PropertyDescriptor,
  type PropertyGroup,
  type ProjectDocument,
  type ThemeDefinition,
  type WidgetNode,
  type WidgetType,
} from "@/core/document";
import { useMemo } from "react";
import {
  createComponentFromNode,
  detachInstance,
  exposeComponentProp,
  resetInstanceOverrides,
  setInstanceVariant,
  setInstanceOverride,
  unexposeComponentProp,
} from "@/core/commands";
import { WrapMenu } from "./WrapMenu";
import { createComponentBlocker } from "@/features/components/ComponentsPanel";
import { runInline } from "@/features/editor/actions";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { CollapsibleGroup, EmptyState, PanelHeader } from "@/shared/ui";
import { SimpleSelect } from "@/components/ui/select";
import { BuiltinSlotsSection } from "./BuiltinSlotsSection";
import { CustomWidgetInspector } from "@/features/custom-widgets/CustomWidgetInspector";
import { NothingSelected, ScreenInspector } from "./ScreenInspector";
import { InstanceContent } from "./InstanceContent";
import { SlotMenu } from "./SlotMenu";
import { commitProp } from "./commit";
import { NodeRuleScope, VisibilitySection } from "./ConditionsSection";
import { ResponsiveSection } from "./ResponsiveSection";
import { AnimationSection } from "./AnimationSection";
import { useRuleRow } from "./rules-ui";
import { ControlField } from "./control-field";
import { ClearButton, useFieldId } from "./controls";
import { getAtPath } from "./path";

const GROUPS: { id: PropertyGroup; label: string }[] = [
  { id: "layout", label: "Layout" },
  { id: "size", label: "Size" },
  { id: "style", label: "Style" },
  { id: "text", label: "Text" },
  { id: "behavior", label: "Behavior" },
];

/** Parameter state of a property of a widget that lives inside a component definition. */
type ExposureContext = { componentId: string; node: WidgetNode; exposed: ExposedProp[] };

function ExposeButton({ exposure, descriptor }: { exposure: ExposureContext; descriptor: PropertyDescriptor }) {
  const { componentId, node, exposed } = exposure;
  const current = exposed.find((e) => e.target.nodeId === node.id && e.target.prop === descriptor.path);
  const blocker = current ? null : exposablePropError(node, descriptor.path);
  const label = current ? `Remove parameter ${current.label}` : `Expose ${descriptor.label} as a component parameter`;
  return (
    <button
      type="button"
      className="studio-btn studio-icon-btn h-6 w-6 shrink-0"
      style={{ color: current ? "var(--studio-accent)" : "var(--studio-muted)" }}
      aria-label={label}
      aria-pressed={Boolean(current)}
      disabled={blocker !== null}
      title={blocker ?? label}
      onClick={() =>
        void runInline((d) =>
          current ? unexposeComponentProp(d, componentId, current.key) : exposeComponentProp(d, componentId, { nodeId: node.id, prop: descriptor.path }),
        )
      }
    >
      <Diamond size={12} fill={current ? "currentColor" : "none"} aria-hidden />
    </button>
  );
}

function PropertyField({
  node,
  descriptor,
  props,
  theme,
  exposure,
}: {
  node: WidgetNode;
  descriptor: PropertyDescriptor;
  props: unknown;
  theme: ThemeDefinition;
  exposure?: ExposureContext;
}) {
  const id = useFieldId();
  const nodeId = node.id;
  const { path, label, control, optional, initial } = descriptor;
  // Conditional values: the compact branch button in the row and its panel under it (not for actions, variable bindings, sample rows).
  const rules = useRuleRow(path, label);
  const value = getAtPath(props, path);
  const commit = (v: unknown) => commitProp(nodeId, path, v);
  const isSet = value !== undefined;
  // A widget bound to a variable takes its value from it: the static value is not editable.
  const boundId = path === "value" || path === "selected" ? (props as { valueVariable?: unknown } | null | undefined)?.valueVariable : undefined;
  const boundName = useEditorStore((s) => (typeof boundId === "string" ? variablesOf(selectDoc(s)).find((v) => v.id === boundId)?.name : undefined));

  let body: React.ReactNode;
  if (typeof boundId === "string") {
    return (
      <div className="grid grid-cols-[84px_1fr] items-start gap-x-2 py-1">
        <span className="pt-1.5 text-xs text-[var(--studio-muted)]">{label}</span>
        <p className="pt-1.5 text-xs text-[var(--studio-muted)]">Bound to {boundName ?? "a variable"}</p>
      </div>
    );
  }
  if (control.kind === "textStyleToken") {
    return (
      <div className="grid grid-cols-[84px_1fr] items-start gap-x-2 gap-y-1 py-1">
        <label htmlFor={id} className="pt-1.5 text-xs text-[var(--studio-muted)]">
          {label}
        </label>
        <div className="flex min-w-0 items-start gap-1">
          <div className="min-w-0 flex-1">
            <SimpleSelect
              id={id}
              label={label}
              value={typeof value === "string" ? value : ""}
              options={[{ value: "", label: "None" }, ...theme.textStyles.map((t) => ({ value: t.id, label: t.name }))]}
              onValueChange={(v) => void commit(v === "" ? undefined : v)}
            />
          </div>
          {rules.button}
        </div>
        {rules.panel}
      </div>
    );
  }
  if (optional && !isSet) {
    body = (
      <button
        type="button"
        className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]"
        aria-label={`Set ${label}`}
        onClick={() => void commit(structuredClone(initial))}
      >
        + Set {label.toLowerCase()}
      </button>
    );
  } else {
    body = <ControlField id={id} label={label} control={control} value={value} theme={theme} onCommit={commit} path={path} rulePath={path} />;
  }

  return (
    <div className="grid grid-cols-[84px_1fr] items-start gap-x-2 gap-y-1 py-1">
      <label htmlFor={id} className="pt-1.5 text-xs text-[var(--studio-muted)]">
        {label}
      </label>
      <div className="flex min-w-0 items-start gap-1">
        <div className="min-w-0 flex-1">{body}</div>
        {optional && isSet && <ClearButton label={`Clear ${label}`} onClick={() => void commit(undefined)} />}
        {exposure && isExposableControl(control) && <ExposeButton exposure={exposure} descriptor={descriptor} />}
        {rules.button}
      </div>
      {rules.panel}
    </div>
  );
}

export function InspectorPanel() {
  const doc = useEditorStore(selectDoc);
  const selectedId = useEditorStore((s) => s.selectedNodeId);
  const activeComponentId = useEditorStore((s) => s.activeComponentId);
  // Derived with useMemo: store selectors must return stable references.
  const loc = useMemo(() => (selectedId ? locateNodeInProject(doc, selectedId) : null), [doc, selectedId]);
  const theme = doc.theme;

  if (!loc) return activeComponentId ? <NothingSelected /> : <ScreenInspector />;

  const node = loc.node;
  if (node.type === "Unsupported") {
    return (
      <div className="flex h-full flex-col">
        <PanelHeader title="Inspector" />
        <EmptyState icon={TriangleAlert} title={`Unsupported: ${node.originalType}`}>
          This widget comes from a newer version or an external file. Its data is preserved but cannot be edited here.
        </EmptyState>
      </div>
    );
  }

  if (node.type === "CustomWidget") {
    return <CustomWidgetInspector key={node.id} doc={doc} node={node} />;
  }

  if (node.type === "ComponentInstance") {
    return <InstanceInspector key={node.id} doc={doc} node={node} />;
  }

  const def = getWidgetDefinition(node.type as WidgetType);
  const owningComponent = loc.owner.kind === "component" ? getComponent(doc, loc.owner.id) : null;
  const exposure: ExposureContext | undefined = owningComponent
    ? { componentId: owningComponent.id, node, exposed: owningComponent.exposedProps }
    : undefined;
  const blocker = createComponentBlocker(doc, node.id);
  return (
    <NodeRuleScope key={node.id} node={node} theme={theme}>
    <div className="flex h-full flex-col">
      <PanelHeader title="Inspector">
        {!activeComponentId && (
          <button type="button" className="studio-btn studio-btn-border" title="App bar, bottom navigation, floating button and drawer of this screen" onClick={() => useEditorStore.getState().select(null)}>
            <LayoutPanelTop size={13} aria-hidden /> Screen
          </button>
        )}
        <button
          type="button"
          className="studio-btn studio-btn-border"
          disabled={blocker !== null}
          title={blocker ?? "Turn this widget into a reusable component"}
          onClick={() => void runInline((d) => createComponentFromNode(d, node.id))}
        >
          <Component size={13} aria-hidden /> Make component
        </button>
        <WrapMenu nodeId={node.id} />
        {owningComponent && slotCandidateError(node) === null && <SlotMenu component={owningComponent} nodeId={node.id} />}
      </PanelHeader>
      <div className="border-b border-[var(--studio-border)] px-3 py-2">
        <p className="text-[13px] font-semibold">{node.editor?.name ?? def.displayName}</p>
        <p className="text-[11px] text-[var(--studio-muted)]">
          {def.displayName} · {node.id}
          {owningComponent && ` · in component ${owningComponent.name}`}
        </p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        <VisibilitySection node={node} />
        <ResponsiveSection node={node} />
        <AnimationSection node={node} />
        <BuiltinSlotsSection node={node} />
        {GROUPS.map((g) => {
          const props = def.properties.filter((p) => p.group === g.id);
          if (props.length === 0) return null;
          return (
            <CollapsibleGroup key={g.id} title={g.label} storageKey={`studio.inspector.${g.id}`}>
              {props.map((p) => (
                <PropertyField key={p.path} node={node} descriptor={p} props={node.props} theme={theme} exposure={exposure} />
              ))}
            </CollapsibleGroup>
          );
        })}
      </div>
    </div>
    </NodeRuleScope>
  );
}

/** Inspector for a component instance: edits the instance's parameter values, never the definition. */
function InstanceInspector({ doc, node }: { doc: ProjectDocument; node: Extract<WidgetNode, { type: "ComponentInstance" }> }) {
  const component = getComponent(doc, node.props.componentId);
  const setActiveComponent = useEditorStore((s) => s.setActiveComponent);
  const overridden = Object.keys(node.props.overrides).length;

  if (!component) {
    return (
      <div className="flex h-full flex-col">
        <PanelHeader title="Inspector" />
        <EmptyState icon={TriangleAlert} title="Missing component">
          The definition of this component no longer exists, so the instance cannot be shown.
        </EmptyState>
      </div>
    );
  }

  return (
    <NodeRuleScope node={node} theme={doc.theme}>
    <div className="flex h-full flex-col">
      <PanelHeader title="Inspector">
        <button type="button" className="studio-btn studio-btn-border" onClick={() => setActiveComponent(component.id)}>
          <Pencil size={13} aria-hidden /> Edit component
        </button>
      </PanelHeader>
      <div className="border-b border-[var(--studio-border)] px-3 py-2">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold">
          <Component size={14} className="text-[var(--studio-accent)]" aria-hidden />
          {node.editor?.name ?? component.name}
        </p>
        <p className="text-[11px] text-[var(--studio-muted)]">Instance of {component.name} · {node.id}</p>
        <div className="mt-2 flex gap-1.5">
          <button
            type="button"
            className="studio-btn studio-btn-border"
            disabled={overridden === 0}
            onClick={() => void runInline((d) => resetInstanceOverrides(d, node.id))}
          >
            <RotateCcw size={12} aria-hidden /> Reset overrides
          </button>
          <button
            type="button"
            className="studio-btn studio-btn-border"
            title="Replace this instance with an independent copy of the component's widgets"
            onClick={() => void runInline((d) => detachInstance(d, node.id))}
          >
            <Unlink size={12} aria-hidden /> Detach
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        <VisibilitySection node={node} />
        {(slotTarget(component) || (component.slots?.length ?? 0) > 0) && <InstanceContent node={node} component={component} />}
        {(component.variants?.length ?? 0) > 0 && (
          <section aria-label="Variant" className="border-b border-[var(--studio-border)] py-2">
            <h3 className="studio-section-title mb-1">Variant</h3>
            <SimpleSelect
              label="Variant"
              value={node.props.variant ?? ""}
              options={[{ value: "", label: "Default" }, ...(component.variants ?? []).map((v) => ({ value: v.key, label: v.name }))]}
              onValueChange={(v) => void runInline((d) => setInstanceVariant(d, node.id, v === "" ? undefined : v))}
            />
            <p className="mt-1 text-[11px] text-[var(--studio-muted)]">A variant is a preset of parameter values. Values you change below still win over it.</p>
          </section>
        )}
        <section aria-label="Parameters" className="py-2">
          <h3 className="studio-section-title mb-1">Parameters</h3>
          {component.exposedProps.length === 0 ? (
            <p className="text-xs leading-relaxed text-[var(--studio-muted)]">
              This component has no parameters. Choose “Edit component”, select a widget and press the ◆ button next to a property to expose it.
            </p>
          ) : (
            component.exposedProps.map((exposed) => (
              <ParameterRow key={exposed.key} node={node} component={component} exposed={exposed} theme={doc.theme} />
            ))
          )}
        </section>
      </div>
    </div>
    </NodeRuleScope>
  );
}

function ParameterRow({
  node,
  component,
  exposed,
  theme,
}: {
  node: Extract<WidgetNode, { type: "ComponentInstance" }>;
  component: NonNullable<ReturnType<typeof getComponent>>;
  exposed: ExposedProp;
  theme: ThemeDefinition;
}) {
  const id = useFieldId();
  const rules = useRuleRow(exposed.key, exposed.label);
  const res = resolveExposure(component, exposed);
  if (!res.ok) {
    return (
      <p role="alert" className="py-1 text-[11px] text-[var(--studio-danger)]">
        {exposed.label}: {res.message}
      </p>
    );
  }
  const isOverridden = exposed.key in node.props.overrides;
  const value = isOverridden ? node.props.overrides[exposed.key] : baseParamValue(component, node.props.variant, exposed.key, res.current);
  const target = findNode(component.root, exposed.target.nodeId);
  return (
    <div className="grid grid-cols-[84px_1fr] items-start gap-x-2 gap-y-1 py-1">
      <label htmlFor={id} className="pt-1.5 text-xs text-[var(--studio-muted)]" title={target ? `${target.editor?.name ?? target.type} › ${res.descriptor.label}` : undefined}>
        {exposed.label}
        {isOverridden && <span aria-label="overridden" className="ml-1 text-[var(--studio-accent)]">•</span>}
      </label>
      <div className="flex min-w-0 items-start gap-1">
        <div className="min-w-0 flex-1">
          <ControlField
            id={id}
            label={exposed.label}
            control={res.descriptor.control}
            value={value}
            theme={theme}
            onCommit={(v) => runInline((d) => setInstanceOverride(d, node.id, exposed.key, v))}
          />
        </div>
        {isOverridden && <ClearButton label={`Reset ${exposed.label} to default`} onClick={() => void runInline((d) => setInstanceOverride(d, node.id, exposed.key, undefined))} />}
        {rules.button}
      </div>
      {rules.panel}
    </div>
  );
}
