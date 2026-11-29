import { z } from "zod";
import { DART_FUNCTION_NAME, DART_RESERVED } from "./names";
import { FUNCTION_IMPORT_LIMIT, functionBodyError, functionImportError } from "./functions";
import { actionSchema, hexColorSchema, type Action } from "./values";
import type { ProjectDocument, WidgetNode } from "./types";

export const CUSTOM_PROP_TYPES = ["string", "int", "double", "bool", "color", "asset", "select", "action", "widget"] as const;
export type CustomPropType = (typeof CUSTOM_PROP_TYPES)[number];
export type CustomPropValue = string | number | boolean | Action | null;
/** One choice of a `select` prop; `value` is stored, `label` is what the user sees. */
export type CustomSelectOption = { value: string; label?: string };
/** A Dart identifier or dotted enum token (`PlayerMode.mediaPlayer`), never arbitrary code. */
export const RAW_DART_TOKEN = /^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*$/;
export const CUSTOM_SELECT_OPTION_LIMIT = 24;

/** One typed property of a custom widget. `widget` props are slots: one widget, put in from the canvas or the layers. */
export type CustomWidgetProp = {
  key: string;
  label?: string;
  type: CustomPropType;
  default?: CustomPropValue;
  /** Required for `select`: the values the inspector offers. */
  options?: CustomSelectOption[];
  /** `select` only: emit the chosen value as a Dart token instead of a string literal. */
  raw?: boolean;
  /** The Dart field is nullable and the instance may store `null`. Not available on a widget slot. */
  nullable?: boolean;
};

/** Whether a custom prop holds a plain value (editable by conditional rules) or a callback. */
export const isCustomValueProp = (prop: CustomWidgetProp): boolean => prop.type !== "widget" && prop.type !== "action";

/**
 * A widget written in Dart: typed props become constructor parameters and fields of a `StatelessWidget`, `body` is the
 * `build(BuildContext context)` method body. Placed on the canvas as a named box; exported as its own file.
 */
export type CustomWidgetDefinition = { id: string; name: string; props: CustomWidgetProp[]; imports?: string[]; body: string; doc?: string };

export const CUSTOM_WIDGET_PROP_LIMIT = 12;
export const CUSTOM_WIDGET_LIMIT = 50;
export const CUSTOM_WIDGET_DOC_LIMIT = 500;
export const defaultCustomWidgetBody = "return const Placeholder();\n";

/** Class names the generated file would clash with (Flutter core and the studio's own widget names). */
const RESERVED_CLASSES = new Set(
  (
    "Widget State StatelessWidget StatefulWidget BuildContext Key Color Colors Icons Theme ThemeData Scaffold AppBar Navigator Material " +
    "Badge Chip Dialog Drawer Banner Table Form Stepper Tooltip Placeholder Builder Overlay Title View Image Text Icon Card Container " +
    "Row Column Stack Padding Center Align Divider Spacer Wrap Opacity Positioned Expanded Flexible SizedBox ListView GridView Switch " +
    "Checkbox Slider TextField ListTile IconButton AspectRatio SingleChildScrollView App MaterialApp"
  ).split(" "),
);
const PROP_RESERVED = new Set(["key", "context", "build", "hashCode", "runtimeType", "toString", "noSuchMethod", "createElement"]);
const CLASS_NAME = /^[A-Z][A-Za-z0-9]{0,39}$/;

/** Why `name` cannot be the class name of a custom widget, or `null`. */
export function customWidgetNameError(name: string): string | null {
  if (!CLASS_NAME.test(name)) return "Use UpperCamelCase: a capital letter followed by letters and digits";
  if (RESERVED_CLASSES.has(name)) return `"${name}" is a Flutter or studio widget name`;
  return null;
}

/** Why `prop` cannot be a prop of a custom widget, or `null`. Defaults must fit the type. */
export function customPropError(prop: CustomWidgetProp): string | null {
  if (!DART_FUNCTION_NAME.test(prop.key)) return `Prop "${prop.key}": use lowerCamelCase`;
  if (DART_RESERVED.has(prop.key) || PROP_RESERVED.has(prop.key)) return `Prop "${prop.key}": the name is reserved`;
  if (prop.type === "select") {
    if (!prop.options?.length) return `Prop "${prop.key}": select needs at least one option`;
    if (prop.options.length > CUSTOM_SELECT_OPTION_LIMIT) return `Prop "${prop.key}": at most ${CUSTOM_SELECT_OPTION_LIMIT} options`;
    const seen = new Set<string>();
    for (const option of prop.options) {
      if (typeof option.value !== "string" || option.value.trim() === "" || (prop.raw === true && !RAW_DART_TOKEN.test(option.value))) return `Prop "${prop.key}": "${option.value}" is not ${prop.raw === true ? "a Dart token" : "a valid option value"}`;
      if (seen.has(option.value)) return `Prop "${prop.key}": the option "${option.value}" is listed twice`;
      seen.add(option.value);
    }
  } else if (prop.options !== undefined) return `Prop "${prop.key}": options are only for select`;
  if (prop.raw !== undefined && prop.type !== "select") return `Prop "${prop.key}": raw is only for select`;
  if (prop.nullable !== undefined && prop.type === "widget") return `Prop "${prop.key}": a widget slot cannot be nullable`;
  if (prop.type === "action" && prop.default !== undefined) return `Prop "${prop.key}": a callback has no default; set it on each instance`;
  if (prop.default === undefined) return null;
  const d = prop.default;
  const fits =
    d === null ? prop.nullable === true
    : prop.type === "action" ? false
    : prop.type === "string" ? typeof d === "string"
    : prop.type === "int" ? typeof d === "number" && Number.isInteger(d)
    : prop.type === "double" ? typeof d === "number" && Number.isFinite(d)
    : prop.type === "bool" ? typeof d === "boolean"
    : prop.type === "color" ? typeof d === "string" && hexColorSchema.safeParse(d).success
    : prop.type === "asset" ? typeof d === "string"
    : prop.type === "select" ? typeof d === "string" && prop.options?.some((o) => o.value === d) === true
    : false;
  return fits ? null : `Prop "${prop.key}": the default is not ${prop.type === "widget" ? "allowed on a widget slot" : `a valid ${prop.type}`}`;
}

/** Why `props` cannot be the props of one custom widget, or `null`. */
export function customPropsError(props: readonly CustomWidgetProp[]): string | null {
  if (props.length > CUSTOM_WIDGET_PROP_LIMIT) return `At most ${CUSTOM_WIDGET_PROP_LIMIT} props`;
  const seen = new Set<string>();
  for (const p of props) {
    const bad = customPropError(p);
    if (bad) return bad;
    if (seen.has(p.key)) return `Prop "${p.key}" is listed twice`;
    seen.add(p.key);
  }
  return null;
}

/** The value a prop starts with when an instance does not set it (also the constructor default in the export). */
export function customPropInitial(prop: CustomWidgetProp): CustomPropValue | undefined {
  if (prop.default !== undefined) return prop.default;
  // A nullable prop with no explicit default starts as null, in the generated constructor and in the inspector.
  if (prop.nullable) return undefined;
  switch (prop.type) {
    case "string": return "";
    case "int":
    case "double": return 0;
    case "bool": return false;
    case "color": return "#000000";
    case "asset": return undefined;
    case "select": return prop.options?.[0]?.value;
    case "action": return undefined;
    case "widget": return undefined;
  }
}

/** Whether `value` is a valid value of `prop` (what an instance may store). */
export const customValueFits = (prop: CustomWidgetProp, value: unknown): boolean =>
  value === null ? prop.nullable === true && prop.type !== "widget"
    : prop.type === "action" ? actionSchema.safeParse(value).success : prop.type !== "widget" && customPropError({ ...prop, default: value as CustomPropValue }) === null;

const propSchema = z
  .strictObject({
    key: z.string(),
    label: z.string().max(60).optional(),
    type: z.enum(CUSTOM_PROP_TYPES),
    default: z.union([z.string(), z.number(), z.boolean(), z.null(), actionSchema]).optional(),
    options: z.array(z.strictObject({ value: z.string().min(1), label: z.string().max(60).optional() })).max(CUSTOM_SELECT_OPTION_LIMIT).optional(),
    raw: z.boolean().optional(),
    nullable: z.boolean().optional(),
  })
  .superRefine((p, ctx) => {
    const error = customPropError(p);
    if (error) ctx.addIssue({ code: "custom", message: error });
  });

export const customWidgetSchema = z
  .strictObject({
    id: z.string().min(1),
    name: z.string().superRefine((name, ctx) => {
      const error = customWidgetNameError(name);
      if (error) ctx.addIssue({ code: "custom", message: error });
    }),
    props: z.array(propSchema).superRefine((props, ctx) => {
      const error = customPropsError(props);
      if (error) ctx.addIssue({ code: "custom", message: error });
    }),
    imports: z
      .array(
        z.string().superRefine((uri, ctx) => {
          const error = functionImportError(uri);
          if (error) ctx.addIssue({ code: "custom", message: error });
        }),
      )
      .max(FUNCTION_IMPORT_LIMIT)
      .optional(),
    body: z.string(),
    doc: z.string().max(CUSTOM_WIDGET_DOC_LIMIT).optional(),
  });
export const customWidgetsSchema = z.array(customWidgetSchema).max(CUSTOM_WIDGET_LIMIT);

export const customWidgetsOf = (doc: ProjectDocument): CustomWidgetDefinition[] => doc.customWidgets ?? [];
export const getCustomWidget = (doc: ProjectDocument, id: string): CustomWidgetDefinition | undefined => customWidgetsOf(doc).find((w) => w.id === id);
export const widgetSlotProps = (def: CustomWidgetDefinition): CustomWidgetProp[] => def.props.filter((p) => p.type === "widget");

type CustomNode = Extract<WidgetNode, { type: "CustomWidget" }>;
/** The `SlotContent` blocks of an instance (one per widget prop), by slot key. */
export const customSlotBlocks = (node: CustomNode): Extract<WidgetNode, { type: "SlotContent" }>[] =>
  node.children.filter((c): c is Extract<WidgetNode, { type: "SlotContent" }> => c.type === "SlotContent");
/** The value an instance gives `prop`: its own, else the definition's default. */
export const customNodeValue = (node: CustomNode, prop: CustomWidgetProp): CustomPropValue | undefined => node.props.values[prop.key] ?? customPropInitial(prop);

/** Layer-3 checks of one instance: the definition exists, values fit their props, slot blocks are one-per-widget-prop with one widget at most. */
export function customWidgetNodeProblems(doc: ProjectDocument, node: CustomNode): string[] {
  const def = getCustomWidget(doc, node.props.widgetId);
  if (!def) return [`unknown custom widget "${node.props.widgetId}"`];
  const problems: string[] = [];
  for (const [key, value] of Object.entries(node.props.values)) {
    const prop = def.props.find((p) => p.key === key);
    if (!prop || prop.type === "widget") problems.push(`"${def.name}" has no value prop "${key}"`);
    else if (!customValueFits(prop, value)) problems.push(`"${def.name}": the value of "${key}" is not a valid ${prop.type}`);
  }
  const slots = new Set(widgetSlotProps(def).map((p) => p.key));
  const seen = new Set<string>();
  for (const child of node.children) {
    if (child.type !== "SlotContent") problems.push(`"${def.name}" only takes content through its widget props`);
    else if (!slots.has(child.props.slot)) problems.push(`"${def.name}" has no widget prop "${child.props.slot}"`);
    else {
      if (seen.has(child.props.slot)) problems.push(`slot "${child.props.slot}" is filled twice`);
      seen.add(child.props.slot);
      if (child.children.length > 1) problems.push(`the "${child.props.slot}" slot holds a single widget`);
    }
  }
  return problems;
}

/** Definition-level problems that depend on the whole project (unique names, body shape). */
export function customWidgetDefinitionProblems(doc: ProjectDocument): { path: string; message: string }[] {
  const issues: { path: string; message: string }[] = [];
  const names = new Set<string>([...doc.components.map((c) => c.name.toLowerCase())]);
  customWidgetsOf(doc).forEach((w, i) => {
    if (names.has(w.name.toLowerCase())) issues.push({ path: `customWidgets[${i}].name`, message: `custom widget name "${w.name}" is used twice` });
    names.add(w.name.toLowerCase());
    const bad = functionBodyError(w.body);
    if (bad) issues.push({ path: `customWidgets[${i}].body`, message: `custom widget "${w.name}": ${bad}` });
  });
  doc.screens.forEach((screen, i) => {
    const bar = screen.scaffold?.customBottomBar;
    if (!bar?.widgetId) return;
    const def = getCustomWidget(doc, bar.widgetId);
    if (!def) {
      issues.push({ path: `screens[${i}].scaffold.customBottomBar.widgetId`, message: `custom bottom bar "${bar.widgetId}" does not exist` });
      return;
    }
    for (const [key, value] of Object.entries(bar.values)) {
      const prop = def.props.find((p) => p.key === key);
      if (!prop || prop.type === "widget") issues.push({ path: `screens[${i}].scaffold.customBottomBar.values.${key}`, message: `"${def.name}" has no value prop "${key}"` });
      else if (!customValueFits(prop, value)) issues.push({ path: `screens[${i}].scaffold.customBottomBar.values.${key}`, message: `"${def.name}": the value of "${key}" is not a valid ${prop.type}` });
    }
  });
  return issues;
}

/** Portable library of custom widgets, shared between projects as a JSON file. */
export type WidgetLibrary = { format: "studio-widget-library"; version: 1; widgets: CustomWidgetDefinition[] };
export const widgetLibraryOf = (doc: ProjectDocument): WidgetLibrary => ({ format: "studio-widget-library", version: 1, widgets: customWidgetsOf(doc) });
export const serializeWidgetLibrary = (doc: ProjectDocument): string => `${JSON.stringify(widgetLibraryOf(doc), null, 2)}\n`;

/** Parses and validates a widget library file. Never mutates the input. */
export function parseWidgetLibrary(text: string): { ok: true; widgets: CustomWidgetDefinition[] } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "This is not valid JSON." };
  }
  if (typeof raw !== "object" || raw === null) return { ok: false, error: "Expected a library object." };
  const value = raw as Partial<WidgetLibrary>;
  if (value.format !== "studio-widget-library" || value.version !== 1 || !Array.isArray(value.widgets)) return { ok: false, error: "Not a Flutter UI Studio widget library (format/version)." };
  const widgets: CustomWidgetDefinition[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const [i, item] of value.widgets.entries()) {
    const parsed = customWidgetSchema.safeParse(item);
    if (!parsed.success) return { ok: false, error: `Widget ${i + 1}: ${parsed.error.issues[0]?.message ?? "invalid"}` };
    if (ids.has(parsed.data.id)) return { ok: false, error: `Widget ${i + 1}: duplicate id` };
    if (names.has(parsed.data.name.toLowerCase())) return { ok: false, error: `Widget ${i + 1}: duplicate name` };
    ids.add(parsed.data.id);
    names.add(parsed.data.name.toLowerCase());
    widgets.push(parsed.data);
  }
  return { ok: true, widgets };
}
