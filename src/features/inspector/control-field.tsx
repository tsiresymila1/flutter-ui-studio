"use client";

import { ChevronDown, ChevronRight, Plus, Square, SquareDashed, Trash2 } from "lucide-react";
import { useContext, useState, type ReactNode } from "react";
import { BINDING_TYPES, singleNodeFlow, defaultInitial, eventValueType, functionsOf, isBindableWidget, routeParams, type FlowAction, type FlowValueType, type StateVariable } from "@/core/document";
import { FlowEditor } from "@/features/flows/FlowEditor";
import { ItemConditionScope, ScaffoldItemCondition } from "./scaffold-condition";
import { PartRuleButtons, useRuleRow } from "./rules-ui";
import { FunctionEditorDialog } from "@/features/functions/FunctionEditorDialog";
import type {
  Action,
  ActionArg,
  ColorValue,
  DataSet,
  DataSource,
  Dimension,
  EdgeInsets,
  IconName,
  ObjectField,
  PropertyControl,
  Radius,
  ThemeDefinition,
} from "@/core/document";
import {
  BooleanControl,
  ClearButton,
  ColorControl,
  DimensionControl,
  EdgeInsetsControl,
  FieldError,
  NumberInput,
  SelectControl,
  TextControl,
} from "./controls";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { SimpleSelect } from "@/components/ui/select";
import { IconControl } from "./icon-control";
import { useSelectedNodeType, useVisibleVariables } from "./variables";

export type ControlFieldProps = {
  id: string;
  label: string;
  control: PropertyControl;
  value: unknown;
  theme: ThemeDefinition;
  /** Returns an error message to show inline, or `null` when the edit was accepted. */
  onCommit: (value: unknown) => string | null;
  /** The property path on the selected widget (an action's flow may read the event value of that callback). */
  path?: string;
  /** Where this value sits in the surrounding rule host (`decoration.border`, `appBar.actions.0`): its fields and list items get a conditional-value button. */
  rulePath?: string;
};

const SIDE_PARTS = [{ key: "top", short: "T" }, { key: "right", short: "R" }, { key: "bottom", short: "B" }, { key: "left", short: "L" }] as const;
const CORNER_PARTS = [{ key: "topLeft", short: "TL" }, { key: "topRight", short: "TR" }, { key: "bottomRight", short: "BR" }, { key: "bottomLeft", short: "BL" }] as const;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Renders the editor for one value according to its descriptor `control`. Recursive for `object` / `list`. */
export function ControlField({ id, label, control, value, theme, onCommit, path, rulePath }: ControlFieldProps): ReactNode {
  const allVariables = useVisibleVariables();
  switch (control.kind) {
    case "text":
      return <TextControl id={id} label={label} value={String(value ?? "")} onCommit={onCommit} multiline={control.multiline} />;
    case "number":
      return <NumberInput id={id} label={label} value={value as number | undefined} spec={control} onCommit={onCommit} />;
    case "select":
      return <SelectControl id={id} label={label} value={value as string | number | undefined} options={control.options} onCommit={onCommit} />;
    case "boolean":
      return <BooleanControl id={id} label={label} value={Boolean(value)} onCommit={onCommit} />;
    case "color":
      return <ColorControl id={id} label={label} value={value as ColorValue | undefined} theme={theme} onCommit={onCommit} />;
    case "dimension":
      return <DimensionControl id={id} label={label} value={value as Dimension | undefined} onCommit={onCommit} />;
    case "edgeInsets":
      return (
        <div className="grid gap-1">
          <EdgeInsetsControl id={id} label={label} value={value as EdgeInsets | undefined} onCommit={onCommit} />
          {value !== undefined && <PartRuleButtons basePath={rulePath} label={label} parts={SIDE_PARTS} />}
        </div>
      );
    case "icon":
      return <IconControl id={id} label={label} value={value as IconName | undefined} onCommit={onCommit} />;
    case "strings":
      return <StringsControl id={id} label={label} itemLabel={control.itemLabel} initialItem={control.initialItem} value={Array.isArray(value) ? (value as string[]) : []} onCommit={onCommit} />;
    case "dataset":
      return <DatasetControl id={id} label={label} value={isObj(value) ? (value as DataSet) : undefined} onCommit={onCommit} />;
    case "asset":
      return <AssetControl id={id} label={label} value={typeof value === "string" ? value : undefined} onCommit={onCommit} />;
    case "radius":
      return (
        <div className="grid gap-1">
          <RadiusControl id={id} label={label} value={value as Radius | undefined} onCommit={onCommit} />
          {typeof value === "object" && value !== null && <PartRuleButtons basePath={rulePath} label={label} parts={CORNER_PARTS} />}
        </div>
      );
    case "object":
      return <ObjectFields id={id} label={label} fields={control.fields} value={isObj(value) ? value : {}} theme={theme} onCommit={onCommit} rulePath={rulePath} />;
    case "list":
      return (
        <ListControl
          id={id}
          label={label}
          itemLabel={control.itemLabel}
          conditionKey={control.conditionKey}
          fields={control.item}
          initialItem={control.initialItem}
          value={Array.isArray(value) ? value : []}
          theme={theme}
          onCommit={onCommit}
          rulePath={rulePath}
        />
      );
    case "action":
      return <ActionControl id={id} label={label} allow={control.allow} value={isObj(value) ? (value as Action) : undefined} onCommit={onCommit} path={path} />;
    case "variable":
      return <VariableControl id={id} label={label} value={typeof value === "string" ? value : undefined} onCommit={onCommit} />;
    case "stateVariable": {
      const options = allVariables.filter((v) => !control.type || v.type === control.type);
      return <SimpleSelect id={id} label={label} value={typeof value === "string" ? value : undefined} placeholder="Choose a variable…" options={options.map((v) => ({ value: v.id, label: `${v.name} (${v.type})` }))} onValueChange={(v) => onCommit(v)} />;
    }
    case "textStyleToken":
      return (
        <SimpleSelect
          id={id}
          label={label}
          value={typeof value === "string" ? value : ""}
          options={[{ value: "", label: "None" }, ...theme.textStyles.map((t) => ({ value: t.id, label: t.name }))]}
          onValueChange={(v) => onCommit(v === "" ? undefined : v)}
        />
      );
  }
}

/** Fields of a plain object, committed as a whole so the schema can validate it atomically. */
function ObjectFields({
  id,
  label,
  fields,
  value,
  theme,
  onCommit,
  rulePath,
}: {
  id: string;
  label: string;
  fields: ObjectField[];
  value: Obj;
  theme: ThemeDefinition;
  onCommit: (value: unknown) => string | null;
  rulePath?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid gap-1.5 rounded-md border border-[var(--studio-border)] p-1.5">
      {fields.map((field) => {
        const commitField = (v: unknown): string | null => {
          const next = { ...value };
          if (v === undefined) delete next[field.key];
          else next[field.key] = v;
          const err = onCommit(next);
          setError(err);
          return err;
        };
        return <ObjectFieldRow key={field.key} id={id} label={label} field={field} value={value[field.key]} theme={theme} commitField={commitField} rulePath={rulePath === undefined ? undefined : `${rulePath}.${field.key}`} />;
      })}
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

/** One field of an object: its control, clear button and the compact conditional-value button, with the rules panel under the row. */
function ObjectFieldRow({ id, label, field, value, theme, commitField, rulePath }: { id: string; label: string; field: ObjectField; value: unknown; theme: ThemeDefinition; commitField: (v: unknown) => string | null; rulePath?: string }) {
  const isSet = value !== undefined;
  const { button, panel } = useRuleRow(rulePath, `${label} ${field.label}`);
  // Actions run flows: they have no conditional value (an If block does that).
  const showRules = field.control.kind !== "action";
  return (
    <div className="grid grid-cols-[72px_1fr] items-start gap-x-1.5 gap-y-1">
      <span className="pt-1.5 text-[11px] text-[var(--studio-muted)]">{field.label}</span>
      <div className="flex min-w-0 items-start gap-1">
        <div className="min-w-0 flex-1">
          {field.optional && !isSet ? (
            <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={`Set ${label} ${field.label}`} onClick={() => commitField(structuredClone(field.initial))}>
              + Set {field.label.toLowerCase()}
            </button>
          ) : (
            <ControlField id={`${id}-${field.key}`} label={`${label} ${field.label}`} control={field.control} value={value} theme={theme} onCommit={commitField} rulePath={rulePath} />
          )}
        </div>
        {field.optional && isSet && <ClearButton label={`Clear ${label} ${field.label}`} onClick={() => commitField(undefined)} />}
        {showRules && button}
      </div>
      {showRules && panel}
    </div>
  );
}

/** The first text an item holds (`Filter`, `Home`…), shown next to its number when it is collapsed. */
function itemSummary(item: unknown): string {
  if (!isObj(item)) return "";
  for (const key of ["label", "title", "text", "name"]) if (typeof item[key] === "string" && item[key]) return item[key] as string;
  return Object.values(item).find((v): v is string => typeof v === "string" && v !== "") ?? "";
}

/** One list item: a header (chevron, title, summary, actions) that collapses its fields. */
function ListItemShell({ title, summary, defaultOpen, actions, children }: { title: string; summary: string; defaultOpen: boolean; actions: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="grid gap-1.5 rounded-md border border-[var(--studio-border)] p-1.5">
      <div className="flex items-center justify-between gap-1">
        <button type="button" className="flex h-6 min-w-0 flex-1 items-center gap-1 rounded text-left" aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} ${title.toLowerCase()}`} onClick={() => setOpen(!open)}>
          {open ? <ChevronDown size={12} aria-hidden className="shrink-0 text-[var(--studio-muted)]" /> : <ChevronRight size={12} aria-hidden className="shrink-0 text-[var(--studio-muted)]" />}
          <span className="shrink-0 text-[11px] font-medium text-[var(--studio-muted)]">{title}</span>
          {!open && summary && <span className="truncate text-[11px]">{summary}</span>}
        </button>
        {actions}
      </div>
      {open && children}
    </div>
  );
}

function ListControl({
  id,
  label,
  itemLabel,
  conditionKey,
  fields,
  initialItem,
  value,
  theme,
  onCommit,
  rulePath,
}: {
  id: string;
  label: string;
  itemLabel: string;
  /** Set on the screen chrome's lists: each item gets a Visible row. */
  conditionKey?: string;
  fields: ObjectField[];
  initialItem: unknown;
  value: unknown[];
  theme: ThemeDefinition;
  onCommit: (value: unknown) => string | null;
  rulePath?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const conditionScope = useContext(ItemConditionScope);
  // Long lists start collapsed (one summary line per item); an item added later opens so it can be filled in.
  const [initialCount] = useState(value.length);
  const commit = (next: unknown[]) => {
    // An empty list is represented by removing the property, which keeps documents minimal.
    const err = onCommit(next.length === 0 ? undefined : next);
    setError(err);
    return err;
  };
  return (
    <div className="grid gap-1.5">
      {value.map((item, index) => {
        const row = (cond: { row: ReactNode; active: boolean } | null) => (
          <ListItemShell key={index} title={`${itemLabel} ${index + 1}`} summary={itemSummary(item)} defaultOpen={initialCount <= 3 || index >= initialCount} actions={
              <span className="flex items-center">
                <button
                  type="button"
                  className="studio-btn studio-icon-btn h-6 w-6 text-[var(--studio-muted)]"
                  aria-label={`Remove ${itemLabel.toLowerCase()} ${index + 1}`}
                  title={`Remove ${itemLabel.toLowerCase()} ${index + 1}`}
                  onClick={() => commit(value.filter((_, i) => i !== index))}
                >
                  <Trash2 size={12} aria-hidden />
                </button>
              </span>
            }>
            {cond?.row}
            <ObjectFields
              id={`${id}-${index}`}
              label={`${label} ${index + 1}`}
              fields={fields}
              value={isObj(item) ? item : {}}
              theme={theme}
              onCommit={(v) => commit(value.map((existing, i) => (i === index ? v : existing)))}
              rulePath={rulePath === undefined ? undefined : `${rulePath}.${index}`}
            />
          </ListItemShell>
        );
        return conditionScope && conditionKey ? (
          <ScaffoldItemCondition key={index} scope={conditionScope} listKey={conditionKey} index={index}>
            {row}
          </ScaffoldItemCondition>
        ) : (
          row(null)
        );
      })}
      <button
        type="button"
        className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]"
        aria-label={`Add ${itemLabel.toLowerCase()}`}
        onClick={() => commit([...value, structuredClone(initialItem)])}
      >
        <Plus size={12} aria-hidden /> Add {itemLabel.toLowerCase()}
      </button>
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

const CORNERS = [
  ["topLeft", "TL"],
  ["topRight", "TR"],
  ["bottomRight", "BR"],
  ["bottomLeft", "BL"],
] as const;

/** One uniform radius, or four independent corners. */
function RadiusControl({
  id,
  label,
  value,
  onCommit,
}: {
  id: string;
  label: string;
  value: Radius | undefined;
  onCommit: (value: unknown) => string | null;
}) {
  const perCorner = typeof value === "object" && value !== null;
  const [error, setError] = useState<string | null>(null);
  const uniform = typeof value === "number" ? value : perCorner ? value.topLeft : 0;

  const toggle = () => {
    const next = perCorner ? uniform : { topLeft: uniform, topRight: uniform, bottomRight: uniform, bottomLeft: uniform };
    setError(onCommit(next));
  };

  return (
    <div className="grid gap-1">
      <div className="flex items-start gap-1.5">
        {perCorner ? (
          <div className="grid flex-1 grid-cols-4 gap-1">
            {CORNERS.map(([key, short]) => (
              <label key={key} className="grid gap-0.5 text-center text-[10px] uppercase text-[var(--studio-muted)]">
                {short}
                <NumberInput
                  id={`${id}-${key}`}
                  label={`${label} ${key}`}
                  value={value[key]}
                  spec={{ min: 0, step: 1 }}
                  compact
                  onCommit={(n) => {
                    const err = onCommit({ ...value, [key]: n });
                    setError(err);
                    return err;
                  }}
                />
              </label>
            ))}
          </div>
        ) : (
          <div className="min-w-0 flex-1">
            <NumberInput id={id} label={label} value={uniform} spec={{ min: 0, step: 1 }} onCommit={onCommit} />
          </div>
        )}
        <button
          type="button"
          className="studio-btn studio-icon-btn studio-btn-border shrink-0 self-end"
          aria-pressed={perCorner}
          aria-label={perCorner ? `${label}: use one radius for all corners` : `${label}: edit corners separately`}
          title={perCorner ? "One radius for all corners" : "Edit corners separately"}
          onClick={toggle}
        >
          {perCorner ? <SquareDashed size={14} aria-hidden /> : <Square size={14} aria-hidden />}
        </button>
      </div>
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

const ACTION_TYPES = [
  { value: "navigate", label: "Go to screen" },
  { value: "back", label: "Go back" },
  { value: "call", label: "Call function" },
  { value: "set", label: "Set variable" },
  { value: "flow", label: "Flow (several steps)" },
] as const;

/** Action editor: what happens when the user taps / changes the widget. */
function ActionControl({
  id,
  label,
  allow,
  value,
  onCommit,
  path,
}: {
  id: string;
  label: string;
  allow: "any" | "call";
  value: Action | undefined;
  onCommit: (value: unknown) => string | null;
  path?: string;
}) {
  const screens = useEditorStore(selectDoc).screens;
  const variables = useVisibleVariables();
  const nodeType = useSelectedNodeType();
  const event: FlowValueType | null = (nodeType && path ? eventValueType(nodeType, path) : undefined) ?? null;
  const [flowOpen, setFlowOpen] = useState(false);
  // The Flows tab asks for this widget's flow to be opened.
  const flowRequest = useEditorStore((s) => s.flowRequest);
  const selectedId = useEditorStore((s) => s.selectedNodeId);
  const flowHere = value?.type === "flow" && path !== undefined && flowRequest?.nodeId === selectedId && flowRequest?.path === path;
  const closeFlow = () => {
    setFlowOpen(false);
    if (flowHere) useEditorStore.getState().requestFlow(null);
  };
  const eventLabel = `${label}${nodeType ? ` (${nodeType})` : ""}`;
  const [error, setError] = useState<string | null>(null);
  const commit = (next: Action) => {
    const err = onCommit(next);
    setError(err);
    return err;
  };
  const current: Action = value ?? (allow === "call" ? { type: "call", name: "" } : { type: "back" });
  const types = ACTION_TYPES.filter((t) => allow === "any" || t.value === "call" || t.value === "flow");

  const changeType = (type: string): string | null => {
    if (type === "navigate") {
      const first = screens[0];
      return first ? commit({ type: "navigate", screenId: first.id, mode: "push", ...(routeParams(first.route ?? "").length ? { params: Object.fromEntries(routeParams(first.route ?? "").map((p) => [p, ""])) } : {}) }) : "This project has no screen to go to";
    }
    if (type === "call") return commit({ type: "call", name: "onAction" });
    if (type === "flow") return commit(asFlow(current));
    if (type === "set") {
      const first = variables[0];
      return first ? commit({ type: "set", variableId: first.id, value: defaultInitial(first.type) }) : "Create a variable in the State tab first";
    }
    return commit({ type: "back" });
  };

  return (
    <div className="grid gap-1.5">
      <SelectControl id={`${id}-type`} label={`${label} type`} value={current.type} options={types.map((t) => ({ value: t.value, label: t.label }))} onCommit={(v) => changeType(String(v))} />
      {current.type === "navigate" && (
        <>
          <SelectControl
            id={`${id}-screen`}
            label={`${label} screen`}
            value={current.screenId}
            options={screens.map((s) => ({ value: s.id, label: s.name }))}
            onCommit={(v) => {
              const target = screens.find((s) => s.id === String(v));
              // Keep the values of parameters the new target also has.
              const params = Object.fromEntries(routeParams(target?.route ?? "").map((p) => [p, current.params?.[p] ?? ""]));
              const { params: _old, ...rest } = current;
              void _old;
              return commit({ ...rest, screenId: String(v), ...(Object.keys(params).length ? { params } : {}) });
            }}
          />
          {routeParams(screens.find((s) => s.id === current.screenId)?.route ?? "").map((param) => (
            <div key={param} className="grid grid-cols-[56px_1fr] items-center gap-x-1.5">
              <label htmlFor={`${id}-param-${param}`} className="text-[11px] text-[var(--studio-muted)]">
                :{param}
              </label>
              <input
                id={`${id}-param-${param}`}
                className="studio-input"
                aria-label={`${label} route parameter ${param}`}
                placeholder={`value of ${param}`}
                value={current.params?.[param] ?? ""}
                onChange={(e) => commit({ ...current, params: { ...(current.params ?? {}), [param]: e.target.value } })}
              />
            </div>
          ))}
          <SelectControl
            id={`${id}-mode`}
            label={`${label} navigation mode`}
            value={current.mode}
            options={[
              { value: "push", label: "Push (keeps back button)" },
              { value: "replace", label: "Replace current screen" },
            ]}
            onCommit={(v) => commit({ ...current, mode: v === "replace" ? "replace" : "push" })}
          />
        </>
      )}
      {current.type === "flow" && (
        <>
          <button type="button" className="studio-btn studio-btn-border w-full justify-start" aria-label={`Edit ${label} flow`} onClick={() => setFlowOpen(true)}>
            Edit flow{current.name ? ` “${current.name}”` : ""} ({current.nodes.length} node{current.nodes.length === 1 ? "" : "s"})
          </button>
          <FlowEditor flow={current} event={event} eventLabel={eventLabel} title={`${nodeType ?? "Widget"} · ${label}`} open={flowOpen || flowHere} onClose={closeFlow} onChange={(next) => commit(next)} />
        </>
      )}
      {current.type !== "flow" && (
        <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={`Open ${label} in the flow editor`} onClick={() => {
          if (commit(asFlow(current)) === null) setFlowOpen(true);
        }}>
          Open in flow editor
        </button>
      )}
      {current.type === "set" && (
        <SetVariableFields id={id} label={label} action={current} variables={variables} onChange={commit} />
      )}
      {current.type === "call" && (
        <>
          <TextControl id={`${id}-name`} label={`${label} function name`} value={current.name} onCommit={(v) => commit({ type: "call", name: String(v), ...(current.args?.length ? { args: current.args } : {}) })} />
          <ActionArgs id={id} label={label} args={current.args ?? []} onChange={(args) => commit({ type: "call", name: current.name, ...(args.length ? { args } : {}) })} />
          <FunctionBodyButton name={current.name} />
        </>
      )}
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

/** Picks one of the project's imported images; imports are managed in the Assets tab. */
function AssetControl({ id, label, value, onCommit }: { id: string; label: string; value: string | undefined; onCommit: (value: unknown) => string | null }) {
  const assets = useEditorStore(selectDoc).assets;
  const [error, setError] = useState<string | null>(null);
  const missing = value !== undefined && !assets.some((a) => a.id === value);
  return (
    <div className="grid gap-1">
      <SimpleSelect
        id={id}
        label={label}
        value={value ?? ""}
        options={[{ value: "", label: assets.length === 0 ? "No images imported" : "None" }, ...assets.map((a) => ({ value: a.id, label: a.name })), ...(missing ? [{ value, label: "Missing asset" }] : [])]}
        onValueChange={(v) => setError(onCommit(v === "" ? undefined : v))}
      />
      {assets.length === 0 && <p className="text-[11px] text-[var(--studio-muted)]">Import images in the Assets tab, or use a URL.</p>}
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

/** Sample rows of a list/grid: column names plus a small table; the first child of the widget is the item template. */
function DatasetControl({ id, label, value, onCommit }: { id: string; label: string; value: DataSet | undefined; onCommit: (value: unknown) => string | null }) {
  const data: DataSet = value ?? { fields: ["title"], rows: [] };
  const variables = useVisibleVariables();
  const [error, setError] = useState<string | null>(null);
  const [fieldsDraft, setFieldsDraft] = useState<string | null>(null);
  const commit = (next: DataSet): string | null => {
    const err = onCommit(next);
    setError(err);
    return err;
  };
  const fieldsText = fieldsDraft ?? data.fields.join(", ");

  const commitFields = (text: string) => {
    const fields = text.split(",").map((f) => f.trim()).filter(Boolean);
    // Keep each column's values when its name is kept at the same position; new columns start empty.
    const rows = data.rows.map((row) => fields.map((_, i) => row[i] ?? ""));
    commit({ ...data, fields, rows });
  };

  const jsonVars = variables.filter((v) => v.type === "json");
  const source = data.source;
  const setSource = (next: DataSource | undefined) => {
    const { source: _old, ...rest } = data;
    void _old;
    return commit(next ? { ...rest, source: next } : rest);
  };

  return (
    <div className="grid gap-1.5">
      <div className="grid grid-cols-[52px_1fr] items-center gap-x-1.5">
        <span className="text-[11px] text-[var(--studio-muted)]">Builder</span>
        <SimpleSelect
          label={`${label} rows source`}
          value={source ? "json" : "sample"}
          options={[{ value: "sample", label: "Sample rows (design only)" }, { value: "json", label: jsonVars.length ? "JSON variable (at run time)" : "JSON variable (create one in Logic first)" }]}
          onValueChange={(v) => (v === "json" ? (jsonVars[0] ? setSource({ variableId: jsonVars[0].id }) : setError("Create a JSON variable in the Logic tab first")) : setSource(undefined))}
        />
      </div>
      {source && (
        <div className="grid gap-1 rounded border border-[var(--studio-border)] p-1.5">
          <SimpleSelect label={`${label} JSON variable`} value={source.variableId} options={jsonVars.map((v) => ({ value: v.id, label: v.name }))} onValueChange={(variableId) => setSource({ ...source, variableId })} />
          <div className="grid grid-cols-[52px_1fr] items-center gap-x-1.5">
            <span className="text-[11px] text-[var(--studio-muted)]">List path</span>
            <input className="studio-input font-mono" aria-label={`${label} list path`} placeholder="empty = the variable is the list, or data.items" defaultValue={source.path ?? ""} onBlur={(e) => setSource({ ...source, ...(e.target.value.trim() ? { path: e.target.value.trim() } : { path: undefined }) })} />
          </div>
          {data.fields.map((f) => (
            <div key={f} className="grid grid-cols-[52px_1fr] items-center gap-x-1.5">
              <code className="truncate text-[11px] text-[var(--studio-muted)]">{`{{${f}}}`}</code>
              <input className="studio-input font-mono" aria-label={`${label} path of ${f}`} placeholder={`${f} (path inside one item)`} defaultValue={source.keys?.[f] ?? ""} onBlur={(e) => setSource({ ...source, keys: { ...(source.keys ?? {}), ...(e.target.value.trim() ? { [f]: e.target.value.trim() } : {}) } })} />
            </div>
          ))}
          <p className="text-[11px] text-[var(--studio-muted)]">The canvas shows the sample rows below; the exported app builds the list from the variable.</p>
        </div>
      )}
      <p className="text-[11px] leading-snug text-[var(--studio-muted)]">
        ListView.builder / GridView.builder: the first child is the item template and repeats once per row. Write <code>{"{{title}}"}</code> in a Text, Button label or Image URL to use a value.
      </p>
      <div className="grid grid-cols-[52px_1fr] items-start gap-x-1.5">
        <span className="pt-1.5 text-[11px] text-[var(--studio-muted)]">Fields</span>
        <input
          id={id}
          className="studio-input"
          aria-label={`${label} fields`}
          placeholder="title, subtitle"
          value={fieldsText}
          onChange={(e) => {
            setFieldsDraft(e.target.value);
            const fields = e.target.value.split(",").map((f) => f.trim()).filter(Boolean);
            if (fields.length > 0) commitFields(e.target.value);
            else setError("Add at least one field name");
          }}
          onBlur={() => setFieldsDraft(null)}
        />
      </div>
      <div className="grid gap-1">
        {data.rows.map((row, r) => (
          <div key={r} className="flex items-center gap-1">
            <span className="w-4 shrink-0 text-center text-[10px] text-[var(--studio-muted)]">{r + 1}</span>
            {data.fields.map((field, c) => (
              <input
                key={`${field}:${c}`}
                className="studio-input min-w-0 flex-1"
                aria-label={`${label} row ${r + 1} ${field}`}
                placeholder={field}
                value={row[c] ?? ""}
                onChange={(e) => commit({ ...data, rows: data.rows.map((existing, i) => (i === r ? existing.map((cell, j) => (j === c ? e.target.value : cell)) : existing)) })}
              />
            ))}
            <button
              type="button"
              className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]"
              aria-label={`Remove ${label} row ${r + 1}`}
              onClick={() => commit({ ...data, rows: data.rows.filter((_, i) => i !== r) })}
            >
              <Trash2 size={12} aria-hidden />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]"
        aria-label={`Add ${label} row`}
        onClick={() => commit({ ...data, rows: [...data.rows, data.fields.map((f) => `${f} ${data.rows.length + 1}`)] })}
      >
        <Plus size={12} aria-hidden /> Add row
      </button>
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

const ARG_TYPES = [
  { value: "null", label: "null" },
  { value: "string", label: "Text" },
  { value: "number", label: "Number" },
  { value: "boolean", label: "Yes/No" },
  { value: "variable", label: "Variable" },
] as const;

/** Literal arguments passed to the called function (after the event value, if any). */
function ActionArgs({ id, label, args, onChange }: { id: string; label: string; args: ActionArg[]; onChange: (args: ActionArg[]) => string | null }) {
  const variables = useVisibleVariables();
  const types = ARG_TYPES.filter((t) => t.value !== "variable" || variables.length > 0);
  const replace = (i: number, next: ActionArg) => onChange(args.map((a, j) => (j === i ? next : a)));
  return (
    <div className="grid gap-1">
      {args.map((arg, i) => (
        <div key={i} className="flex items-center gap-1">
          <div className="w-[74px] shrink-0">
            <SimpleSelect
              label={`${label} argument ${i + 1} type`}
              value={arg.type}
              options={types.map((t) => ({ value: t.value, label: t.label }))}
              onValueChange={(type) =>
                replace(i, type === "null" ? { type: "null" } : type === "number" ? { type: "number", value: 0 } : type === "boolean" ? { type: "boolean", value: true } : type === "variable" ? { type: "variable", variableId: variables[0]?.id ?? "" } : { type: "string", value: "" })
              }
            />
          </div>
          {arg.type === "null" ? (
            <span className="min-w-0 flex-1 self-center font-mono text-xs text-[var(--studio-muted)]">null</span>
          ) : arg.type === "variable" ? (
            <div className="min-w-0 flex-1">
              <SimpleSelect
                label={`${label} argument ${i + 1}`}
                value={arg.variableId}
                options={variables.map((v) => ({ value: v.id, label: v.name }))}
                onValueChange={(variableId) => replace(i, { type: "variable", variableId })}
              />
            </div>
          ) : arg.type === "boolean" ? (
            <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label={`${label} argument ${i + 1}`} checked={arg.value} onChange={(e) => replace(i, { type: "boolean", value: e.target.checked })} />
          ) : arg.type === "number" ? (
            <input
              type="number"
              step="any"
              className="studio-input min-w-0 flex-1"
              aria-label={`${label} argument ${i + 1}`}
              value={arg.value}
              onChange={(e) => e.target.value !== "" && replace(i, { type: "number", value: Number(e.target.value) })}
            />
          ) : (
            <input className="studio-input min-w-0 flex-1" aria-label={`${label} argument ${i + 1}`} value={arg.value} onChange={(e) => replace(i, { type: "string", value: e.target.value })} />
          )}
          <button
            type="button"
            className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]"
            aria-label={`Remove ${label} argument ${i + 1}`}
            onClick={() => onChange(args.filter((_, j) => j !== i))}
          >
            <Trash2 size={12} aria-hidden />
          </button>
        </div>
      ))}
      {args.length < 4 && (
        <button
          id={`${id}-add-arg`}
          type="button"
          className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]"
          aria-label={`Add ${label} argument`}
          onClick={() => onChange([...args, { type: "string", value: "" }])}
        >
          <Plus size={12} aria-hidden /> Add argument
        </button>
      )}
    </div>
  );
}

/** An ordered list of plain text values (radio options…): one input per entry, add and remove. */
function StringsControl({ id, label, itemLabel, initialItem, value, onCommit }: { id: string; label: string; itemLabel: string; initialItem: string; value: string[]; onCommit: (value: unknown) => string | null }) {
  const [error, setError] = useState<string | null>(null);
  const commit = (next: string[]) => {
    const err = onCommit(next);
    setError(err);
    return err;
  };
  return (
    <div className="grid gap-1">
      {value.map((entry, i) => (
        <div key={i} className="flex items-center gap-1">
          <input id={i === 0 ? id : undefined} className="studio-input min-w-0 flex-1" aria-label={`${label} ${i + 1}`} value={entry} onChange={(e) => commit(value.map((v, j) => (j === i ? e.target.value : v)))} />
          <button type="button" className="studio-btn studio-icon-btn h-6 w-6 shrink-0 text-[var(--studio-muted)]" aria-label={`Remove ${label} ${i + 1}`} onClick={() => commit(value.filter((_, j) => j !== i))}>
            <Trash2 size={12} aria-hidden />
          </button>
        </div>
      ))}
      <button type="button" className="studio-btn studio-btn-border w-full justify-start text-[var(--studio-muted)]" aria-label={`Add ${itemLabel.toLowerCase()}`} onClick={() => commit([...value, `${initialItem} ${value.length + 1}`])}>
        <Plus size={12} aria-hidden /> Add {itemLabel.toLowerCase()}
      </button>
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

/** "Bind to variable": the variables of the widget's type that this selection can use (none selected = not bound). */
function VariableControl({ id, label, value, onCommit }: { id: string; label: string; value: string | undefined; onCommit: (value: unknown) => string | null }) {
  const nodeType = useSelectedNodeType();
  const visible = useVisibleVariables();
  const [error, setError] = useState<string | null>(null);
  const wanted = nodeType && isBindableWidget(nodeType) ? BINDING_TYPES[nodeType] : null;
  const options = visible.filter((v) => v.type === wanted);
  const missing = value !== undefined && !options.some((v) => v.id === value);
  return (
    <div className="grid gap-1">
      <SimpleSelect
        id={id}
        label={label}
        value={value ?? ""}
        options={[
          { value: "", label: options.length === 0 && value === undefined ? `No ${wanted ?? ""} variable yet` : "None" },
          ...options.map((v) => ({ value: v.id, label: v.name })),
          ...(missing && value ? [{ value, label: "Unavailable variable" }] : []),
        ]}
        onValueChange={(v) => setError(onCommit(v === "" ? undefined : v))}
      />
      {options.length === 0 && value === undefined && <p className="text-[11px] text-[var(--studio-muted)]">Create a {wanted} variable in the State tab, then bind it here.</p>}
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

/** `set` action: which variable, and the literal to write (an input that matches the variable's type). */
function SetVariableFields({ id, label, action, variables, onChange }: { id: string; label: string; action: Extract<Action, { type: "set" }>; variables: StateVariable[]; onChange: (next: Action) => string | null }) {
  const variable = variables.find((v) => v.id === action.variableId);
  return (
    <>
      <SimpleSelect
        label={`${label} variable`}
        value={action.variableId}
        options={[...variables.map((v) => ({ value: v.id, label: v.name })), ...(variable ? [] : [{ value: action.variableId, label: "Unavailable variable" }])]}
        onValueChange={(variableId) => {
          const next = variables.find((v) => v.id === variableId);
          if (next) onChange({ type: "set", variableId, value: defaultInitial(next.type) });
        }}
      />
      {variable?.type === "bool" ? (
        <label className="flex items-center gap-2 text-xs text-[var(--studio-muted)]">
          <input type="checkbox" className="h-4 w-4 accent-[var(--studio-accent)]" aria-label={`${label} value`} checked={action.value === true} onChange={(e) => onChange({ ...action, value: e.target.checked })} />
          {action.value === true ? "true" : "false"}
        </label>
      ) : variable ? (
        <input
          id={`${id}-set-value`}
          type={variable.type === "string" ? "text" : "number"}
          step={variable.type === "int" ? 1 : "any"}
          className="studio-input"
          aria-label={`${label} value`}
          value={String(action.value)}
          onChange={(e) => {
            if (variable.type === "string") onChange({ ...action, value: e.target.value });
            else if (e.target.value !== "") onChange({ ...action, value: Number(e.target.value) });
          }}
        />
      ) : null}
    </>
  );
}

/** Opens the Dart body editor of the called function (creating the definition on first use). */
function FunctionBodyButton({ name }: { name: string }) {
  const defined = useEditorStore((s) => functionsOf(selectDoc(s)).some((f) => f.name === name));
  const [open, setOpen] = useState(false);
  if (!name) return null;
  return (
    <>
      <button type="button" className="studio-btn studio-btn-border w-full justify-start" aria-label={defined ? `Edit body of ${name}` : `Write body of ${name}`} onClick={() => setOpen(true)}>
        {defined ? "Edit function body" : "Write function body"}
      </button>
      {!defined && <p className="text-[11px] leading-snug text-[var(--studio-muted)]">No body yet: exports an empty <code>{name}</code> stub with a TODO.</p>}
      <FunctionEditorDialog name={name} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** A simple action as a one-node flow (the starting point of the flow editor); a flow stays as it is. */
function asFlow(action: Action): FlowAction {
  switch (action.type) {
    case "flow":
      return action;
    case "navigate":
      return singleNodeFlow({ type: "navigate", screenId: action.screenId, mode: action.mode, ...(action.params ? { params: action.params } : {}) });
    case "back":
      return singleNodeFlow({ type: "back" });
    case "set":
      return singleNodeFlow({ type: "update", variableId: action.variableId, op: "set", value: { type: "value", value: action.value } });
    case "call":
      return singleNodeFlow({
        type: "call",
        name: action.name,
        ...(action.args?.length ? { args: action.args.map((a) => (a.type === "variable" ? { type: "variable" as const, variableId: a.variableId } : { type: "value" as const, value: a.type === "null" ? "null" : a.value })) } : {}),
      });
  }
}
