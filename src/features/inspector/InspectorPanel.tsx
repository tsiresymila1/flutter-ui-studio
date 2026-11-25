"use client";

import { MousePointer2, TriangleAlert } from "lucide-react";
import {
  getWidgetDefinition,
  type ColorValue,
  type Dimension,
  type EdgeInsets,
  type PropertyDescriptor,
  type PropertyGroup,
  type ThemeDefinition,
  type WidgetType,
} from "@/core/document";
import { useMemo } from "react";
import { locateNodeInProject } from "@/core/document";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { EmptyState, PanelHeader } from "@/shared/ui";
import { commitProp } from "./commit";
import {
  BooleanControl,
  ClearButton,
  ColorControl,
  DimensionControl,
  EdgeInsetsControl,
  NumberInput,
  SelectControl,
  TextControl,
  useFieldId,
} from "./controls";
import { getAtPath } from "./path";

const GROUPS: { id: PropertyGroup; label: string }[] = [
  { id: "layout", label: "Layout" },
  { id: "size", label: "Size" },
  { id: "style", label: "Style" },
  { id: "text", label: "Text" },
  { id: "behavior", label: "Behavior" },
];

function PropertyField({
  nodeId,
  descriptor,
  props,
  theme,
}: {
  nodeId: string;
  descriptor: PropertyDescriptor;
  props: unknown;
  theme: ThemeDefinition;
}) {
  const id = useFieldId();
  const { path, label, control, optional, initial } = descriptor;
  const value = getAtPath(props, path);
  const commit = (v: unknown) => commitProp(nodeId, path, v);
  const isSet = value !== undefined;

  let body: React.ReactNode;
  if (control.kind === "textStyleToken") {
    return (
      <div className="grid grid-cols-[84px_1fr] items-start gap-x-2 py-1">
        <label htmlFor={id} className="pt-1.5 text-xs text-[var(--studio-muted)]">
          {label}
        </label>
        <select
          id={id}
          className="studio-input"
          value={typeof value === "string" ? value : ""}
          onChange={(e) => void commit(e.target.value === "" ? undefined : e.target.value)}
        >
          <option value="">None</option>
          {theme.textStyles.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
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
    switch (control.kind) {
      case "text":
        body = <TextControl id={id} label={label} value={String(value ?? "")} onCommit={commit} multiline={control.multiline} />;
        break;
      case "number":
        body = <NumberInput id={id} label={label} value={value as number | undefined} spec={control} onCommit={commit} />;
        break;
      case "select":
        body = <SelectControl id={id} label={label} value={value as string | number | undefined} options={control.options} onCommit={commit} />;
        break;
      case "boolean":
        body = <BooleanControl id={id} label={label} value={Boolean(value)} onCommit={commit} />;
        break;
      case "color":
        body = <ColorControl id={id} label={label} value={value as ColorValue | undefined} theme={theme} onCommit={commit} />;
        break;
      case "dimension":
        body = <DimensionControl id={id} label={label} value={value as Dimension | undefined} onCommit={commit} />;
        break;
      case "edgeInsets":
        body = <EdgeInsetsControl id={id} label={label} value={value as EdgeInsets | undefined} onCommit={commit} />;
        break;
    }
  }

  return (
    <div className="grid grid-cols-[84px_1fr] items-start gap-x-2 gap-y-1 py-1">
      <label htmlFor={id} className="pt-1.5 text-xs text-[var(--studio-muted)]">
        {label}
      </label>
      <div className="flex min-w-0 items-start gap-1">
        <div className="min-w-0 flex-1">{body}</div>
        {optional && isSet && <ClearButton label={`Clear ${label}`} onClick={() => void commit(undefined)} />}
      </div>
    </div>
  );
}

export function InspectorPanel() {
  const doc = useEditorStore(selectDoc);
  const selectedId = useEditorStore((s) => s.selectedNodeId);
  // Derived with useMemo: store selectors must return stable references.
  const loc = useMemo(() => (selectedId ? locateNodeInProject(doc, selectedId) : null), [doc, selectedId]);
  const theme = doc.theme;

  if (!loc) {
    return (
      <div className="flex h-full flex-col">
        <PanelHeader title="Inspector" />
        <EmptyState icon={MousePointer2} title="Nothing selected">
          Select a widget on the canvas or in Layers to edit its properties.
        </EmptyState>
      </div>
    );
  }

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

  const def = getWidgetDefinition(node.type as WidgetType);
  return (
    <div className="flex h-full flex-col" key={node.id}>
      <PanelHeader title="Inspector" />
      <div className="border-b border-[var(--studio-border)] px-3 py-2">
        <p className="text-[13px] font-semibold">{node.editor?.name ?? def.displayName}</p>
        <p className="text-[11px] text-[var(--studio-muted)]">
          {def.displayName} · {node.id}
        </p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        {GROUPS.map((g) => {
          const props = def.properties.filter((p) => p.group === g.id);
          if (props.length === 0) return null;
          return (
            <section key={g.id} aria-label={g.label} className="border-b border-[var(--studio-border)] py-2 last:border-b-0">
              <h3 className="studio-section-title mb-1">{g.label}</h3>
              {props.map((p) => (
                <PropertyField key={p.path} nodeId={node.id} descriptor={p} props={node.props} theme={theme} />
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
