import type { ZodType } from "zod";
import { BOX_FITS, KEYBOARD_TYPES, propsSchemas, WIDGET_TYPES, type PropsMap, type WidgetType } from "./props";
import { navigationTargets } from "./flows";
import { TEXT_STYLE_FIELDS } from "./scaffold";
import { ALIGNMENTS } from "./values";
import type { Action, BoxDecoration, ColorValue, TextStyleProps } from "./values";

export type ChildRule = "none" | "single" | "multi";
export type WidgetCategory = "basic" | "layout" | "scroll" | "component";
export type PropertyGroup = "layout" | "size" | "style" | "text" | "behavior";

export type SelectOption = { value: string | number; label: string };

export type PropertyControl =
  | { kind: "text"; multiline?: boolean }
  | { kind: "number"; min?: number; max?: number; step?: number; integer?: boolean }
  | { kind: "select"; options: SelectOption[] }
  | { kind: "boolean" }
  | { kind: "color" }
  | { kind: "dimension" }
  | { kind: "edgeInsets" }
  | { kind: "radius" }
  /** A Material icon from the curated set, chosen from a searchable grid. */
  | { kind: "icon" }
  /** An ordered list of plain strings (radio options…). */
  | { kind: "strings"; itemLabel: string; initialItem: string }
  /** Sample rows for a list/grid item template (`DataSet`), edited as a small table. */
  | { kind: "dataset" }
  /** An imported asset, chosen from the project's assets (stored as the asset id). */
  | { kind: "asset" }
  /** What happens on an interaction: go to a screen, go back, or call a named function. `call` limits it to functions. */
  | { kind: "action"; allow: "any" | "call" }
  /** Two-way binding to a state variable of the widget's type (stored as the variable id). Not a component parameter. */
  | { kind: "variable" }
  /** Picks a state variable by id, optionally of one type (a reference, not a binding). */
  | { kind: "stateVariable"; type?: import("./state").StateVariableType }
  | { kind: "textStyleToken" }
  /** A plain object whose fields are all required (border side, gradient, shadow…). Committed as a whole. */
  | { kind: "object"; fields: ObjectField[] }
  /** An ordered list of objects (e.g. box shadows). */
  | { kind: "list"; itemLabel: string; item: ObjectField[]; initialItem: unknown; /** Scaffold lists whose items can have a visibility condition: the key of the list in its part (`actions`, `tabs`, `items`). */ conditionKey?: string };

/** `optional` fields start unset (shown as "+ Set …") and can be cleared; `initial` is applied when set. */
export type ObjectField = { key: string; label: string; control: PropertyControl; optional?: boolean; initial?: unknown };

/** Control kinds a component author can turn into a parameter (Dart type in parentheses). */
export const EXPOSABLE_CONTROLS = ["text", "number", "boolean", "color", "dimension", "edgeInsets", "action"] as const;
export type ExposableControlKind = (typeof EXPOSABLE_CONTROLS)[number];
export const isExposableControl = (c: PropertyControl): c is Extract<PropertyControl, { kind: ExposableControlKind }> =>
  (EXPOSABLE_CONTROLS as readonly string[]).includes(c.kind);

/** Describes one editable property. `path` is dotted (e.g. `style.fontSize`) into the node's props. */
export type PropertyDescriptor = {
  path: string;
  label: string;
  group: PropertyGroup;
  control: PropertyControl;
  /** Optional props can be cleared; `initial` is applied when the user enables them. */
  optional?: boolean;
  initial?: unknown;
};

export type NodeReferences = {
  colorTokenIds: string[];
  textStyleTokenIds: string[];
  assetIds: string[];
  screenIds: string[];
};

export type WidgetDefinition<T extends WidgetType = WidgetType> = {
  type: T;
  displayName: string;
  category: WidgetCategory;
  description: string;
  /** Lucide icon name used by the widget library. */
  icon: string;
  propsSchema: ZodType<PropsMap[T]>;
  /** Returns a fresh object on every call; never share defaults. */
  defaultProps: () => PropsMap[T];
  childRule: ChildRule;
  /** When set, the widget is only valid directly under one of these parents. */
  allowedParents?: WidgetType[];
  properties: PropertyDescriptor[];
  codegenKey: string;
  collectReferences?: (props: PropsMap[T]) => Partial<NodeReferences>;
};

const opt = (values: readonly string[]): SelectOption[] => values.map((v) => ({ value: v, label: v }));

const screenRefs = (a: Action | undefined): string[] => navigationTargets(a);

const colorRefs = (c: ColorValue | undefined): string[] => (c && "tokenId" in c ? [c.tokenId] : []);

function styleRefs(style: TextStyleProps | undefined): Partial<NodeReferences> {
  if (!style) return {};
  return {
    colorTokenIds: colorRefs(style.color),
    textStyleTokenIds: style.tokenId ? [style.tokenId] : [],
  };
}

function decorationRefs(d: BoxDecoration | undefined): string[] {
  if (!d) return [];
  return [
    ...colorRefs(d.color),
    ...colorRefs(d.gradient?.from),
    ...colorRefs(d.gradient?.to),
    ...colorRefs(d.border?.color),
    ...Object.values(d.borderSides ?? {}).flatMap((side) => colorRefs(side?.color)),
    ...(d.boxShadow ?? []).flatMap((s) => colorRefs(s.color)),
  ];
}

/** Screen ids targeted by `navigate` actions stored inside component-instance overrides (action parameters). */
export function overrideScreenRefs(overrides: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const v of Object.values(overrides)) {
    if (typeof v === "object" && v !== null && (v as { type?: unknown }).type === "navigate" && typeof (v as { screenId?: unknown }).screenId === "string") out.push((v as { screenId: string }).screenId);
  }
  return out;
}

/** Color token ids stored inside component-instance overrides (`{ tokenId }` objects). */
export function overrideColorRefs(overrides: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const v of Object.values(overrides)) {
    if (typeof v === "object" && v !== null && !Array.isArray(v)) {
      const keys = Object.keys(v);
      const id = (v as Record<string, unknown>).tokenId;
      if (keys.length === 1 && typeof id === "string") out.push(id);
    }
  }
  return out;
}

const MAIN_AXIS = ["start", "center", "end", "spaceBetween", "spaceAround", "spaceEvenly"];
const CROSS_AXIS = ["start", "center", "end", "stretch"];
const CLIPS = ["none", "hardEdge", "antiAlias", "antiAliasWithSaveLayer"];
const SCROLL_DIRECTIONS = ["vertical", "horizontal"];
const FONT_WEIGHT_OPTIONS: SelectOption[] = [100, 200, 300, 400, 500, 600, 700, 800, 900].map((v) => ({ value: v, label: String(v) }));
const ICON_CONTROL: PropertyControl = { kind: "icon" };
const SAMPLE_DATA = { fields: ["title", "subtitle"], rows: [["First item", "Details one"], ["Second item", "Details two"], ["Third item", "Details three"]] };
const BLACK = { hex: "#000000" };
const WHITE = { hex: "#FFFFFF" };
const PRIMARY = { hex: "#5B4AF7" };
const ALL_8 = { top: 8, right: 8, bottom: 8, left: 8 };

const num = (min?: number, step = 1, integer?: boolean): PropertyControl => ({ kind: "number", min, step, integer });

function flexProperties(): PropertyDescriptor[] {
  return [
    { path: "mainAxisAlignment", label: "Main axis", group: "layout", control: { kind: "select", options: opt(MAIN_AXIS) } },
    { path: "crossAxisAlignment", label: "Cross axis", group: "layout", control: { kind: "select", options: opt(CROSS_AXIS) } },
    { path: "mainAxisSize", label: "Main size", group: "size", control: { kind: "select", options: opt(["min", "max"]) } },
    { path: "spacing", label: "Spacing", group: "layout", control: num(0) },
  ];
}

const flexDefaults = () => ({
  mainAxisAlignment: "start" as const,
  crossAxisAlignment: "center" as const,
  mainAxisSize: "max" as const,
  spacing: 0,
});

const SHADOW_FIELDS: ObjectField[] = [
  { key: "color", label: "Color", control: { kind: "color" } },
  { key: "offsetX", label: "Offset X", control: num() },
  { key: "offsetY", label: "Offset Y", control: num() },
  { key: "blurRadius", label: "Blur", control: num(0) },
  { key: "spreadRadius", label: "Spread", control: num() },
];

const BORDER_FIELDS: ObjectField[] = [
  { key: "width", label: "Width", control: num(0, 0.5) },
  { key: "color", label: "Color", control: { kind: "color" } },
];

const GRADIENT_FIELDS: ObjectField[] = [
  { key: "kind", label: "Type", control: { kind: "select", options: opt(["linear", "radial", "sweep"]) }, optional: true, initial: "radial" },
  { key: "from", label: "From", control: { kind: "color" } },
  { key: "to", label: "To", control: { kind: "color" } },
  { key: "begin", label: "Begin", control: { kind: "select", options: opt(ALIGNMENTS) } },
  { key: "end", label: "End", control: { kind: "select", options: opt(ALIGNMENTS) } },
  { key: "radius", label: "Radius", control: num(0.01, 0.05), optional: true, initial: 0.5 },
];

const SIDE_INITIAL = { width: 1, color: { hex: "#79747E" } };
const BORDER_SIDES_FIELDS: ObjectField[] = (["top", "right", "bottom", "left"] as const).map((side) => ({
  key: side,
  label: side[0].toUpperCase() + side.slice(1),
  control: { kind: "object", fields: BORDER_FIELDS } as PropertyControl,
  optional: true,
  initial: SIDE_INITIAL,
}));

const definitions: { [K in WidgetType]: WidgetDefinition<K> } = {
  Text: {
    type: "Text",
    displayName: "Text",
    category: "basic",
    description: "A run of text with a single style.",
    icon: "Type",
    propsSchema: propsSchemas.Text,
    defaultProps: () => ({ text: "Text" }),
    childRule: "none",
    properties: [
      { path: "text", label: "Content", group: "text", control: { kind: "text", multiline: true } },
      { path: "style.tokenId", label: "Text style", group: "text", control: { kind: "textStyleToken" }, optional: true, initial: "" },
      { path: "style.fontSize", label: "Font size", group: "text", control: num(1), optional: true, initial: 14 },
      { path: "style.fontWeight", label: "Weight", group: "text", control: { kind: "select", options: FONT_WEIGHT_OPTIONS }, optional: true, initial: 400 },
      { path: "style.fontStyle", label: "Style", group: "text", control: { kind: "select", options: opt(["normal", "italic"]) }, optional: true, initial: "normal" },
      { path: "style.fontFamily", label: "Font family", group: "text", control: { kind: "text" }, optional: true, initial: "Roboto" },
      { path: "style.color", label: "Color", group: "style", control: { kind: "color" }, optional: true, initial: BLACK },
      { path: "style.decoration", label: "Decoration", group: "style", control: { kind: "select", options: opt(["none", "underline", "overline", "lineThrough"]) }, optional: true, initial: "underline" },
      { path: "style.height", label: "Line height", group: "text", control: num(0.1, 0.1), optional: true, initial: 1.2 },
      { path: "style.letterSpacing", label: "Letter spacing", group: "text", control: num(undefined, 0.1), optional: true, initial: 0.5 },
      { path: "style.wordSpacing", label: "Word spacing", group: "text", control: num(undefined, 0.5), optional: true, initial: 2 },
      { path: "textAlign", label: "Align", group: "text", control: { kind: "select", options: opt(["left", "center", "right", "justify", "start", "end"]) }, optional: true, initial: "left" },
      { path: "maxLines", label: "Max lines", group: "behavior", control: num(1, 1, true), optional: true, initial: 1 },
      { path: "overflow", label: "Overflow", group: "behavior", control: { kind: "select", options: opt(["clip", "ellipsis", "fade"]) }, optional: true, initial: "ellipsis" },
      { path: "softWrap", label: "Soft wrap", group: "behavior", control: { kind: "boolean" }, optional: true, initial: true },
      { path: "semanticsLabel", label: "Semantics", group: "behavior", control: { kind: "text" }, optional: true, initial: "" },
      { path: "onTap", label: "On tap", group: "behavior", control: { kind: "action", allow: "any" }, optional: true, initial: { type: "back" } },
    ],
    codegenKey: "Text",
    collectReferences: (p) => ({ ...styleRefs(p.style), screenIds: screenRefs(p.onTap) }),
  },
  Icon: {
    type: "Icon",
    displayName: "Icon",
    category: "basic",
    description: "A Material icon.",
    icon: "Star",
    propsSchema: propsSchemas.Icon,
    defaultProps: () => ({ icon: "star" }),
    childRule: "none",
    properties: [
      { path: "icon", label: "Icon", group: "style", control: ICON_CONTROL },
      { path: "size", label: "Size", group: "size", control: num(1), optional: true, initial: 24 },
      { path: "color", label: "Color", group: "style", control: { kind: "color" }, optional: true, initial: BLACK },
      { path: "semanticLabel", label: "Semantic label", group: "behavior", control: { kind: "text" }, optional: true, initial: "" },
      { path: "onTap", label: "On tap", group: "behavior", control: { kind: "action", allow: "any" }, optional: true, initial: { type: "back" } },
    ],
    codegenKey: "Icon",
    collectReferences: (p) => ({ colorTokenIds: colorRefs(p.color), screenIds: screenRefs(p.onTap) }),
  },
  Button: {
    type: "Button",
    displayName: "Button",
    category: "basic",
    description: "Material button (elevated, filled, outlined, or text) with optional icon and style overrides.",
    icon: "MousePointerClick",
    propsSchema: propsSchemas.Button,
    defaultProps: () => ({ label: "Button", variant: "elevated" as const, enabled: true }),
    childRule: "none",
    properties: [
      { path: "label", label: "Label", group: "text", control: { kind: "text" } },
      { path: "variant", label: "Variant", group: "style", control: { kind: "select", options: opt(["elevated", "filled", "outlined", "text"]) } },
      { path: "icon", label: "Icon", group: "style", control: ICON_CONTROL, optional: true, initial: "add" },
      { path: "iconSize", label: "Icon size", group: "style", control: num(1), optional: true, initial: 18 },
      { path: "iconColor", label: "Icon color", group: "style", control: { kind: "color" }, optional: true, initial: BLACK },
      { path: "enabled", label: "Enabled", group: "behavior", control: { kind: "boolean" } },
      { path: "onPressed", label: "On press", group: "behavior", control: { kind: "action", allow: "any" }, optional: true, initial: { type: "back" } },
      { path: "backgroundColor", label: "Background", group: "style", control: { kind: "color" }, optional: true, initial: { hex: "#6750A4" } },
      { path: "foregroundColor", label: "Foreground", group: "style", control: { kind: "color" }, optional: true, initial: { hex: "#FFFFFF" } },
      { path: "side", label: "Border", group: "style", control: { kind: "object", fields: BORDER_FIELDS }, optional: true, initial: { width: 1, color: { hex: "#79747E" } } },
      { path: "borderRadius", label: "Radius", group: "style", control: num(0), optional: true, initial: 20 },
      { path: "elevation", label: "Elevation", group: "style", control: num(0, 0.5), optional: true, initial: 2 },
      { path: "fontSize", label: "Font size", group: "text", control: num(1), optional: true, initial: 14 },
      { path: "fontWeight", label: "Weight", group: "text", control: { kind: "select", options: FONT_WEIGHT_OPTIONS }, optional: true, initial: 500 },
      { path: "padding", label: "Padding", group: "layout", control: { kind: "edgeInsets" }, optional: true, initial: { top: 12, right: 24, bottom: 12, left: 24 } },
      { path: "minWidth", label: "Min width", group: "size", control: { kind: "dimension" }, optional: true, initial: 64 },
      { path: "minHeight", label: "Min height", group: "size", control: { kind: "dimension" }, optional: true, initial: 40 },
    ],
    codegenKey: "Button",
    collectReferences: (p) => ({
      colorTokenIds: [...colorRefs(p.backgroundColor), ...colorRefs(p.foregroundColor), ...colorRefs(p.side?.color), ...colorRefs(p.iconColor)],
      screenIds: screenRefs(p.onPressed),
    }),
  },
  Container: {
    type: "Container",
    displayName: "Container",
    category: "layout",
    description: "A box with optional size, constraints, padding, margin, alignment and decoration.",
    icon: "Square",
    propsSchema: propsSchemas.Container,
    defaultProps: () => ({ width: 100, height: 100, decoration: { color: { hex: "#E0E0E0" } } }),
    childRule: "single",
    properties: [
      { path: "width", label: "Width", group: "size", control: { kind: "dimension" }, optional: true, initial: 100 },
      { path: "height", label: "Height", group: "size", control: { kind: "dimension" }, optional: true, initial: 100 },
      { path: "constraints.minWidth", label: "Min width", group: "size", control: { kind: "dimension" }, optional: true, initial: 0 },
      { path: "constraints.maxWidth", label: "Max width", group: "size", control: { kind: "dimension" }, optional: true, initial: 300 },
      { path: "constraints.minHeight", label: "Min height", group: "size", control: { kind: "dimension" }, optional: true, initial: 0 },
      { path: "constraints.maxHeight", label: "Max height", group: "size", control: { kind: "dimension" }, optional: true, initial: 300 },
      { path: "padding", label: "Padding", group: "layout", control: { kind: "edgeInsets" }, optional: true, initial: ALL_8 },
      { path: "margin", label: "Margin", group: "layout", control: { kind: "edgeInsets" }, optional: true, initial: ALL_8 },
      { path: "alignment", label: "Alignment", group: "layout", control: { kind: "select", options: opt(ALIGNMENTS) }, optional: true, initial: "center" },
      { path: "clipBehavior", label: "Clip", group: "behavior", control: { kind: "select", options: opt(CLIPS) }, optional: true, initial: "hardEdge" },
      { path: "decoration.color", label: "Background", group: "style", control: { kind: "color" }, optional: true, initial: { hex: "#E0E0E0" } },
      { path: "decoration.gradient", label: "Gradient", group: "style", control: { kind: "object", fields: GRADIENT_FIELDS }, optional: true, initial: { from: { hex: "#6750A4" }, to: { hex: "#D0BCFF" }, begin: "topLeft", end: "bottomRight" } },
      { path: "decoration.shape", label: "Shape", group: "style", control: { kind: "select", options: opt(["rectangle", "circle"]) }, optional: true, initial: "rectangle" },
      { path: "decoration.borderRadius", label: "Radius", group: "style", control: { kind: "radius" }, optional: true, initial: 8 },
      { path: "decoration.border", label: "Border", group: "style", control: { kind: "object", fields: BORDER_FIELDS }, optional: true, initial: { width: 1, color: { hex: "#79747E" } } },
      { path: "decoration.borderSides", label: "Side borders", group: "style", control: { kind: "object", fields: BORDER_SIDES_FIELDS }, optional: true, initial: { bottom: SIDE_INITIAL } },
      {
        path: "decoration.boxShadow",
        label: "Shadows",
        group: "style",
        control: { kind: "list", itemLabel: "Shadow", item: SHADOW_FIELDS, initialItem: { color: { hex: "#40000000" }, offsetX: 0, offsetY: 2, blurRadius: 6, spreadRadius: 0 } },
        optional: true,
        initial: [{ color: { hex: "#40000000" }, offsetX: 0, offsetY: 2, blurRadius: 6, spreadRadius: 0 }],
      },
      { path: "onTap", label: "On tap", group: "behavior", control: { kind: "action", allow: "any" }, optional: true, initial: { type: "back" } },
    ],
    codegenKey: "Container",
    collectReferences: (p) => ({ colorTokenIds: decorationRefs(p.decoration), screenIds: screenRefs(p.onTap) }),
  },
  Row: {
    type: "Row",
    displayName: "Row",
    category: "layout",
    description: "Lays out children horizontally.",
    icon: "Columns3",
    propsSchema: propsSchemas.Row,
    defaultProps: flexDefaults,
    childRule: "multi",
    properties: flexProperties(),
    codegenKey: "Row",
  },
  Column: {
    type: "Column",
    displayName: "Column",
    category: "layout",
    description: "Lays out children vertically.",
    icon: "Rows3",
    propsSchema: propsSchemas.Column,
    defaultProps: flexDefaults,
    childRule: "multi",
    properties: flexProperties(),
    codegenKey: "Column",
  },
  Padding: {
    type: "Padding",
    displayName: "Padding",
    category: "layout",
    description: "Insets its child by the given padding.",
    icon: "Frame",
    propsSchema: propsSchemas.Padding,
    defaultProps: () => ({ padding: { ...ALL_8 } }),
    childRule: "single",
    properties: [{ path: "padding", label: "Padding", group: "layout", control: { kind: "edgeInsets" } }],
    codegenKey: "Padding",
  },
  SizedBox: {
    type: "SizedBox",
    displayName: "SizedBox",
    category: "layout",
    description: "A box with a fixed size, or empty space.",
    icon: "RectangleHorizontal",
    propsSchema: propsSchemas.SizedBox,
    defaultProps: () => ({ width: 16, height: 16 }),
    childRule: "single",
    properties: [
      { path: "width", label: "Width", group: "size", control: { kind: "dimension" }, optional: true, initial: 16 },
      { path: "height", label: "Height", group: "size", control: { kind: "dimension" }, optional: true, initial: 16 },
    ],
    codegenKey: "SizedBox",
  },
  Center: {
    type: "Center",
    displayName: "Center",
    category: "layout",
    description: "Centers its child within the available space.",
    icon: "Crosshair",
    propsSchema: propsSchemas.Center,
    defaultProps: () => ({}),
    childRule: "single",
    properties: [
      { path: "widthFactor", label: "Width factor", group: "size", control: num(0, 0.1), optional: true, initial: 1 },
      { path: "heightFactor", label: "Height factor", group: "size", control: num(0, 0.1), optional: true, initial: 1 },
    ],
    codegenKey: "Center",
  },
  Align: {
    type: "Align",
    displayName: "Align",
    category: "layout",
    description: "Aligns its child within the available space.",
    icon: "AlignCenterHorizontal",
    propsSchema: propsSchemas.Align,
    defaultProps: () => ({ alignment: "center" as const }),
    childRule: "single",
    properties: [
      { path: "alignment", label: "Alignment", group: "layout", control: { kind: "select", options: opt(ALIGNMENTS) } },
      { path: "widthFactor", label: "Width factor", group: "size", control: num(0, 0.1), optional: true, initial: 1 },
      { path: "heightFactor", label: "Height factor", group: "size", control: num(0, 0.1), optional: true, initial: 1 },
    ],
    codegenKey: "Align",
  },
  Stack: {
    type: "Stack",
    displayName: "Stack",
    category: "layout",
    description: "Overlays children; use Positioned for absolute placement.",
    icon: "Layers2",
    propsSchema: propsSchemas.Stack,
    defaultProps: () => ({ alignment: "topLeft" as const, fit: "loose" as const }),
    childRule: "multi",
    properties: [
      { path: "alignment", label: "Alignment", group: "layout", control: { kind: "select", options: opt(ALIGNMENTS) } },
      { path: "fit", label: "Fit", group: "size", control: { kind: "select", options: opt(["loose", "expand"]) } },
      { path: "clipBehavior", label: "Clip", group: "behavior", control: { kind: "select", options: opt(CLIPS) }, optional: true, initial: "none" },
    ],
    codegenKey: "Stack",
  },
  Positioned: {
    type: "Positioned",
    displayName: "Positioned",
    category: "layout",
    description: "Absolutely positions its child inside a Stack.",
    icon: "Move",
    propsSchema: propsSchemas.Positioned,
    defaultProps: () => ({ left: 0, top: 0 }),
    childRule: "single",
    allowedParents: ["Stack"],
    properties: [
      { path: "left", label: "Left", group: "layout", control: num(), optional: true, initial: 0 },
      { path: "top", label: "Top", group: "layout", control: num(), optional: true, initial: 0 },
      { path: "right", label: "Right", group: "layout", control: num(), optional: true, initial: 0 },
      { path: "bottom", label: "Bottom", group: "layout", control: num(), optional: true, initial: 0 },
      { path: "width", label: "Width", group: "size", control: num(0), optional: true, initial: 100 },
      { path: "height", label: "Height", group: "size", control: num(0), optional: true, initial: 100 },
    ],
    codegenKey: "Positioned",
  },
  Expanded: {
    type: "Expanded",
    displayName: "Expanded",
    category: "layout",
    description: "Makes a Row/Column child fill the remaining main-axis space.",
    icon: "Maximize2",
    propsSchema: propsSchemas.Expanded,
    defaultProps: () => ({ flex: 1 }),
    childRule: "single",
    allowedParents: ["Row", "Column"],
    properties: [{ path: "flex", label: "Flex", group: "layout", control: num(1, 1, true) }],
    codegenKey: "Expanded",
  },
  Flexible: {
    type: "Flexible",
    displayName: "Flexible",
    category: "layout",
    description: "Lets a Row/Column child use up to its share of free space.",
    icon: "Minimize2",
    propsSchema: propsSchemas.Flexible,
    defaultProps: () => ({ flex: 1, fit: "loose" as const }),
    childRule: "single",
    allowedParents: ["Row", "Column"],
    properties: [
      { path: "flex", label: "Flex", group: "layout", control: num(1, 1, true) },
      { path: "fit", label: "Fit", group: "layout", control: { kind: "select", options: opt(["loose", "tight"]) } },
    ],
    codegenKey: "Flexible",
  },
  Spacer: {
    type: "Spacer",
    displayName: "Spacer",
    category: "layout",
    description: "Empty flexible space between Row/Column children.",
    icon: "SeparatorHorizontal",
    propsSchema: propsSchemas.Spacer,
    defaultProps: () => ({ flex: 1 }),
    childRule: "none",
    allowedParents: ["Row", "Column"],
    properties: [{ path: "flex", label: "Flex", group: "layout", control: num(1, 1, true) }],
    codegenKey: "Spacer",
  },
  Divider: {
    type: "Divider",
    displayName: "Divider",
    category: "basic",
    description: "A thin horizontal line.",
    icon: "Minus",
    propsSchema: propsSchemas.Divider,
    defaultProps: () => ({}),
    childRule: "none",
    properties: [
      { path: "thickness", label: "Thickness", group: "size", control: num(0, 0.5), optional: true, initial: 1 },
      { path: "height", label: "Space", group: "size", control: num(0), optional: true, initial: 16 },
      { path: "indent", label: "Indent", group: "layout", control: num(0), optional: true, initial: 16 },
      { path: "endIndent", label: "End indent", group: "layout", control: num(0), optional: true, initial: 16 },
      { path: "color", label: "Color", group: "style", control: { kind: "color" }, optional: true, initial: { hex: "#CAC4D0" } },
    ],
    codegenKey: "Divider",
    collectReferences: (p) => ({ colorTokenIds: colorRefs(p.color) }),
  },
  Image: {
    type: "Image",
    displayName: "Image",
    category: "basic",
    description: "A picture from an imported asset or a URL, with fit, size and rounded corners.",
    icon: "ImageIcon",
    propsSchema: propsSchemas.Image,
    defaultProps: () => ({ fit: "cover" as const, width: 120, height: 120 }),
    childRule: "none",
    properties: [
      { path: "asset", label: "Asset", group: "style", control: { kind: "asset" } },
      { path: "url", label: "URL", group: "style", control: { kind: "text" }, optional: true, initial: "https://example.com/image.png" },
      { path: "fit", label: "Fit", group: "style", control: { kind: "select", options: opt(BOX_FITS) } },
      { path: "width", label: "Width", group: "size", control: { kind: "dimension" }, optional: true, initial: 120 },
      { path: "height", label: "Height", group: "size", control: { kind: "dimension" }, optional: true, initial: 120 },
      { path: "borderRadius", label: "Radius", group: "style", control: { kind: "radius" }, optional: true, initial: 12 },
      { path: "semanticLabel", label: "Description", group: "behavior", control: { kind: "text" }, optional: true, initial: "" },
      { path: "onTap", label: "On tap", group: "behavior", control: { kind: "action", allow: "any" }, optional: true, initial: { type: "back" } },
    ],
    codegenKey: "Image",
    collectReferences: (p) => ({ assetIds: p.asset ? [p.asset] : [], screenIds: screenRefs(p.onTap) }),
  },
  IconButton: {
    type: "IconButton",
    displayName: "IconButton",
    category: "basic",
    description: "A tappable icon (standard, filled, tonal or outlined).",
    icon: "CircleDot",
    propsSchema: propsSchemas.IconButton,
    defaultProps: () => ({ icon: "favorite" as const, variant: "standard" as const, enabled: true }),
    childRule: "none",
    properties: [
      { path: "icon", label: "Icon", group: "style", control: ICON_CONTROL },
      { path: "variant", label: "Variant", group: "style", control: { kind: "select", options: opt(["standard", "filled", "filledTonal", "outlined"]) } },
      { path: "size", label: "Icon size", group: "size", control: num(1), optional: true, initial: 24 },
      { path: "color", label: "Color", group: "style", control: { kind: "color" }, optional: true, initial: BLACK },
      { path: "tooltip", label: "Tooltip", group: "behavior", control: { kind: "text" }, optional: true, initial: "" },
      { path: "enabled", label: "Enabled", group: "behavior", control: { kind: "boolean" } },
      { path: "onPressed", label: "On press", group: "behavior", control: { kind: "action", allow: "any" }, optional: true, initial: { type: "back" } },
    ],
    codegenKey: "IconButton",
    collectReferences: (p) => ({ colorTokenIds: colorRefs(p.color), screenIds: screenRefs(p.onPressed) }),
  },
  TextField: {
    type: "TextField",
    displayName: "TextField",
    category: "basic",
    description: "A Material text input with label, hint, helper/error text and icons.",
    icon: "TextCursorInput",
    propsSchema: propsSchemas.TextField,
    defaultProps: () => ({ labelText: "Label", border: "outline" as const, filled: false, obscureText: false, enabled: true }),
    childRule: "multi",
    properties: [
      { path: "labelText", label: "Label", group: "text", control: { kind: "text" }, optional: true, initial: "Label" },
      { path: "hintText", label: "Hint", group: "text", control: { kind: "text" }, optional: true, initial: "Hint" },
      { path: "helperText", label: "Helper text", group: "text", control: { kind: "text" }, optional: true, initial: "Helper" },
      { path: "errorText", label: "Error text", group: "text", control: { kind: "text" }, optional: true, initial: "Error" },
      { path: "prefixIcon", label: "Prefix icon", group: "style", control: ICON_CONTROL, optional: true, initial: "search" },
      { path: "prefixIconColor", label: "Prefix color", group: "style", control: { kind: "color" }, optional: true, initial: BLACK },
      { path: "prefixIconSize", label: "Prefix size", group: "style", control: num(1), optional: true, initial: 24 },
      { path: "suffixIcon", label: "Suffix icon", group: "style", control: ICON_CONTROL, optional: true, initial: "visibility" },
      { path: "suffixIconColor", label: "Suffix color", group: "style", control: { kind: "color" }, optional: true, initial: BLACK },
      { path: "suffixIconSize", label: "Suffix size", group: "style", control: num(1), optional: true, initial: 24 },
      { path: "border", label: "Border", group: "style", control: { kind: "select", options: opt(["outline", "underline", "none"]) } },
      { path: "filled", label: "Filled", group: "style", control: { kind: "boolean" } },
      { path: "fillColor", label: "Fill color", group: "style", control: { kind: "color" }, optional: true, initial: { hex: "#F3EDF7" } },
      { path: "textAlign", label: "Text align", group: "text", control: { kind: "select", options: opt(["left", "center", "right", "start", "end"]) }, optional: true, initial: "left" },
      { path: "keyboardType", label: "Keyboard", group: "behavior", control: { kind: "select", options: opt(KEYBOARD_TYPES) }, optional: true, initial: "text" },
      { path: "obscureText", label: "Obscure text", group: "behavior", control: { kind: "boolean" } },
      { path: "minLines", label: "Min lines", group: "behavior", control: num(1, 1, true), optional: true, initial: 1 },
      { path: "maxLines", label: "Max lines", group: "behavior", control: num(1, 1, true), optional: true, initial: 1 },
      { path: "enabled", label: "Enabled", group: "behavior", control: { kind: "boolean" } },
      { path: "valueVariable", label: "Bind to", group: "behavior", control: { kind: "variable" } },
      { path: "textStyle", label: "Text style", group: "text", control: { kind: "object", fields: TEXT_STYLE_FIELDS }, optional: true, initial: { fontSize: 16 } },
      { path: "labelStyle", label: "Label style", group: "text", control: { kind: "object", fields: TEXT_STYLE_FIELDS }, optional: true, initial: { fontSize: 16 } },
      { path: "hintStyle", label: "Hint style", group: "text", control: { kind: "object", fields: TEXT_STYLE_FIELDS }, optional: true, initial: { fontSize: 16 } },
      {
        path: "validation",
        label: "Validation",
        group: "behavior",
        control: {
          kind: "object",
          fields: [
            { key: "required", label: "Required", control: { kind: "boolean" }, optional: true, initial: true },
            { key: "minLength", label: "Min length", control: num(1, 1, true), optional: true, initial: 3 },
            { key: "email", label: "Must be an email", control: { kind: "boolean" }, optional: true, initial: true },
            { key: "message", label: "Error message", control: { kind: "text" }, optional: true, initial: "Please check this field" },
          ],
        },
        optional: true,
        initial: { required: true },
      },
      { path: "onChanged", label: "On change", group: "behavior", control: { kind: "action", allow: "call" }, optional: true, initial: { type: "call", name: "onTextChanged" } },
      { path: "onSubmitted", label: "On submit", group: "behavior", control: { kind: "action", allow: "call" }, optional: true, initial: { type: "call", name: "onTextSubmitted" } },
    ],
    codegenKey: "TextField",
    collectReferences: (p) => {
      const styles = [p.textStyle, p.labelStyle, p.hintStyle].map(styleRefs);
      return {
        colorTokenIds: [...colorRefs(p.fillColor), ...colorRefs(p.prefixIconColor), ...colorRefs(p.suffixIconColor), ...styles.flatMap((s) => s.colorTokenIds ?? [])],
        textStyleTokenIds: styles.flatMap((s) => s.textStyleTokenIds ?? []),
      };
    },
  },
  Checkbox: {
    type: "Checkbox",
    displayName: "Checkbox",
    category: "basic",
    description: "A Material checkbox.",
    icon: "SquareCheck",
    propsSchema: propsSchemas.Checkbox,
    defaultProps: () => ({ value: false, enabled: true }),
    childRule: "none",
    properties: [
      { path: "value", label: "Checked", group: "behavior", control: { kind: "boolean" } },
      { path: "enabled", label: "Enabled", group: "behavior", control: { kind: "boolean" } },
      { path: "activeColor", label: "Active color", group: "style", control: { kind: "color" }, optional: true, initial: { hex: "#6750A4" } },
      { path: "valueVariable", label: "Bind to", group: "behavior", control: { kind: "variable" } },
      { path: "onChanged", label: "On change", group: "behavior", control: { kind: "action", allow: "call" }, optional: true, initial: { type: "call", name: "onCheckChanged" } },
    ],
    codegenKey: "Checkbox",
    collectReferences: (p) => ({ colorTokenIds: colorRefs(p.activeColor) }),
  },
  Switch: {
    type: "Switch",
    displayName: "Switch",
    category: "basic",
    description: "A Material on/off switch.",
    icon: "ToggleLeft",
    propsSchema: propsSchemas.Switch,
    defaultProps: () => ({ value: false, enabled: true }),
    childRule: "none",
    properties: [
      { path: "value", label: "On", group: "behavior", control: { kind: "boolean" } },
      { path: "enabled", label: "Enabled", group: "behavior", control: { kind: "boolean" } },
      { path: "activeColor", label: "Active color", group: "style", control: { kind: "color" }, optional: true, initial: { hex: "#6750A4" } },
      { path: "valueVariable", label: "Bind to", group: "behavior", control: { kind: "variable" } },
      { path: "onChanged", label: "On change", group: "behavior", control: { kind: "action", allow: "call" }, optional: true, initial: { type: "call", name: "onSwitchChanged" } },
    ],
    codegenKey: "Switch",
    collectReferences: (p) => ({ colorTokenIds: colorRefs(p.activeColor) }),
  },
  ListTile: {
    type: "ListTile",
    displayName: "ListTile",
    category: "basic",
    description: "A row with leading icon, title, subtitle and trailing icon (ListTile).",
    icon: "ListTree",
    propsSchema: propsSchemas.ListTile,
    defaultProps: () => ({ title: "Title", subtitle: "Subtitle", leadingIcon: "person" as const, dense: false, enabled: true }),
    childRule: "multi",
    properties: [
      { path: "title", label: "Title", group: "text", control: { kind: "text" } },
      { path: "subtitle", label: "Subtitle", group: "text", control: { kind: "text" }, optional: true, initial: "Subtitle" },
      { path: "leadingIcon", label: "Leading icon", group: "style", control: ICON_CONTROL, optional: true, initial: "person" },
      { path: "trailingIcon", label: "Trailing icon", group: "style", control: ICON_CONTROL, optional: true, initial: "chevron_right" },
      { path: "iconColor", label: "Icon color", group: "style", control: { kind: "color" }, optional: true, initial: BLACK },
      { path: "dense", label: "Dense", group: "style", control: { kind: "boolean" } },
      { path: "enabled", label: "Enabled", group: "behavior", control: { kind: "boolean" } },
      { path: "onTap", label: "On tap", group: "behavior", control: { kind: "action", allow: "any" }, optional: true, initial: { type: "back" } },
    ],
    codegenKey: "ListTile",
    collectReferences: (p) => ({ colorTokenIds: colorRefs(p.iconColor), screenIds: screenRefs(p.onTap) }),
  },
  Slider: {
    type: "Slider",
    displayName: "Slider",
    category: "basic",
    description: "A Material slider between a minimum and a maximum.",
    icon: "SlidersHorizontal",
    propsSchema: propsSchemas.Slider,
    defaultProps: () => ({ value: 0.5, min: 0, max: 1, enabled: true }),
    childRule: "none",
    properties: [
      { path: "value", label: "Value", group: "behavior", control: num(undefined, 0.1) },
      { path: "min", label: "Min", group: "behavior", control: num(undefined, 0.1) },
      { path: "max", label: "Max", group: "behavior", control: num(undefined, 0.1) },
      { path: "divisions", label: "Divisions", group: "behavior", control: num(1, 1, true), optional: true, initial: 10 },
      { path: "activeColor", label: "Active color", group: "style", control: { kind: "color" }, optional: true, initial: { hex: "#6750A4" } },
      { path: "enabled", label: "Enabled", group: "behavior", control: { kind: "boolean" } },
      { path: "valueVariable", label: "Bind to", group: "behavior", control: { kind: "variable" } },
      { path: "onChanged", label: "On change", group: "behavior", control: { kind: "action", allow: "call" }, optional: true, initial: { type: "call", name: "onSliderChanged" } },
    ],
    codegenKey: "Slider",
    collectReferences: (p) => ({ colorTokenIds: colorRefs(p.activeColor) }),
  },
  RadioGroup: {
    type: "RadioGroup",
    displayName: "RadioGroup",
    category: "basic",
    description: "A list of radio options where one is selected (RadioGroup + RadioListTile, Flutter 3.32+).",
    icon: "CircleDot",
    propsSchema: propsSchemas.RadioGroup,
    defaultProps: () => ({ options: ["Option A", "Option B"], selected: 0, enabled: true }),
    childRule: "none",
    properties: [
      { path: "options", label: "Options", group: "text", control: { kind: "strings", itemLabel: "Option", initialItem: "Option" } },
      { path: "selected", label: "Selected", group: "behavior", control: num(0, 1, true) },
      { path: "activeColor", label: "Active color", group: "style", control: { kind: "color" }, optional: true, initial: { hex: "#6750A4" } },
      { path: "enabled", label: "Enabled", group: "behavior", control: { kind: "boolean" } },
      { path: "valueVariable", label: "Bind to", group: "behavior", control: { kind: "variable" } },
      { path: "onChanged", label: "On change", group: "behavior", control: { kind: "action", allow: "call" }, optional: true, initial: { type: "call", name: "onOptionChanged" } },
    ],
    codegenKey: "RadioGroup",
    collectReferences: (p) => ({ colorTokenIds: colorRefs(p.activeColor) }),
  },
  Card: {
    type: "Card",
    displayName: "Card",
    category: "layout",
    description: "A Material card: elevated rounded surface around one child.",
    icon: "RectangleHorizontal",
    propsSchema: propsSchemas.Card,
    defaultProps: () => ({}),
    childRule: "single",
    properties: [
      { path: "color", label: "Color", group: "style", control: { kind: "color" }, optional: true, initial: { hex: "#FFFFFF" } },
      { path: "elevation", label: "Elevation", group: "style", control: num(0, 0.5), optional: true, initial: 1 },
      { path: "borderRadius", label: "Radius", group: "style", control: { kind: "radius" }, optional: true, initial: 12 },
      { path: "margin", label: "Margin", group: "layout", control: { kind: "edgeInsets" }, optional: true, initial: { top: 4, right: 4, bottom: 4, left: 4 } },
      { path: "clipBehavior", label: "Clip", group: "behavior", control: { kind: "select", options: opt(CLIPS) }, optional: true, initial: "antiAlias" },
      { path: "onTap", label: "On tap", group: "behavior", control: { kind: "action", allow: "any" }, optional: true, initial: { type: "back" } },
    ],
    codegenKey: "Card",
    collectReferences: (p) => ({ colorTokenIds: colorRefs(p.color), screenIds: screenRefs(p.onTap) }),
  },
  Opacity: {
    type: "Opacity",
    displayName: "Opacity",
    category: "layout",
    description: "Makes its child partially transparent.",
    icon: "Eclipse",
    propsSchema: propsSchemas.Opacity,
    defaultProps: () => ({ opacity: 0.5 }),
    childRule: "single",
    properties: [{ path: "opacity", label: "Opacity", group: "style", control: num(0, 0.05) }],
    codegenKey: "Opacity",
  },
  AspectRatio: {
    type: "AspectRatio",
    displayName: "AspectRatio",
    category: "layout",
    description: "Sizes its child to a width / height ratio.",
    icon: "Ratio",
    propsSchema: propsSchemas.AspectRatio,
    defaultProps: () => ({ aspectRatio: 1.5 }),
    childRule: "single",
    properties: [{ path: "aspectRatio", label: "Ratio (w/h)", group: "size", control: num(0.01, 0.1) }],
    codegenKey: "AspectRatio",
  },
  Wrap: {
    type: "Wrap",
    displayName: "Wrap",
    category: "layout",
    description: "Lays out children in runs and wraps to the next line when full.",
    icon: "WrapText",
    propsSchema: propsSchemas.Wrap,
    defaultProps: () => ({
      direction: "horizontal" as const,
      alignment: "start" as const,
      runAlignment: "start" as const,
      crossAxisAlignment: "start" as const,
      spacing: 8,
      runSpacing: 8,
    }),
    childRule: "multi",
    properties: [
      { path: "direction", label: "Direction", group: "layout", control: { kind: "select", options: opt(SCROLL_DIRECTIONS) } },
      { path: "alignment", label: "Alignment", group: "layout", control: { kind: "select", options: opt(MAIN_AXIS) } },
      { path: "runAlignment", label: "Run alignment", group: "layout", control: { kind: "select", options: opt(MAIN_AXIS) } },
      { path: "crossAxisAlignment", label: "Cross axis", group: "layout", control: { kind: "select", options: opt(["start", "center", "end"]) } },
      { path: "spacing", label: "Spacing", group: "layout", control: num(0) },
      { path: "runSpacing", label: "Run spacing", group: "layout", control: num(0) },
    ],
    codegenKey: "Wrap",
  },
  AsyncBuilder: {
    type: "AsyncBuilder",
    displayName: "Async builder",
    category: "layout",
    description: "Shows a spinner while loading, the child with data, or an error message. Driven by a Set async state flow block.",
    icon: "sync",
    propsSchema: propsSchemas.AsyncBuilder,
    defaultProps: () => ({ statusVariableId: "", dataVariableId: "", loadingText: "Loading…", errorText: "Something went wrong" }),
    childRule: "single",
    properties: [
      { path: "statusVariableId", label: "Status variable (text)", group: "behavior", control: { kind: "stateVariable", type: "string" } },
      { path: "dataVariableId", label: "Data variable (JSON)", group: "behavior", control: { kind: "stateVariable", type: "json" } },
      { path: "errorVariableId", label: "Error variable (text)", group: "behavior", control: { kind: "stateVariable", type: "string" }, optional: true },
      { path: "loadingText", label: "Loading text", group: "text", control: { kind: "text" } },
      { path: "errorText", label: "Error text", group: "text", control: { kind: "text" } },
    ],
    codegenKey: "AsyncBuilder",
  },
  ListView: {
    type: "ListView",
    displayName: "ListView",
    category: "scroll",
    description: "A scrollable list. Set Data to export a ListView.builder from sample rows or a JSON variable.",
    icon: "List",
    propsSchema: propsSchemas.ListView,
    defaultProps: () => ({ scrollDirection: "vertical" as const, shrinkWrap: false, itemSpacing: 0 }),
    childRule: "multi",
    properties: [
      { path: "scrollDirection", label: "Direction", group: "layout", control: { kind: "select", options: opt(SCROLL_DIRECTIONS) } },
      { path: "padding", label: "Padding", group: "layout", control: { kind: "edgeInsets" }, optional: true, initial: ALL_8 },
      { path: "itemSpacing", label: "Item spacing", group: "layout", control: num(0) },
      { path: "shrinkWrap", label: "Shrink wrap", group: "size", control: { kind: "boolean" } },
      { path: "data", label: "Builder data", group: "behavior", control: { kind: "dataset" }, optional: true, initial: SAMPLE_DATA },
    ],
    codegenKey: "ListView",
  },
  SingleChildScrollView: {
    type: "SingleChildScrollView",
    displayName: "ScrollView",
    category: "scroll",
    description: "Makes one child scrollable (SingleChildScrollView).",
    icon: "ScrollText",
    propsSchema: propsSchemas.SingleChildScrollView,
    defaultProps: () => ({ scrollDirection: "vertical" as const }),
    childRule: "single",
    properties: [
      { path: "scrollDirection", label: "Direction", group: "layout", control: { kind: "select", options: opt(SCROLL_DIRECTIONS) } },
      { path: "padding", label: "Padding", group: "layout", control: { kind: "edgeInsets" }, optional: true, initial: ALL_8 },
    ],
    codegenKey: "SingleChildScrollView",
  },
  GridView: {
    type: "GridView",
    displayName: "GridView",
    category: "scroll",
    description: "A scrollable grid. Set Data to export a GridView.builder from sample rows or a JSON variable.",
    icon: "Grid3x3",
    propsSchema: propsSchemas.GridView,
    defaultProps: () => ({
      scrollDirection: "vertical" as const,
      crossAxisCount: 2,
      mainAxisSpacing: 8,
      crossAxisSpacing: 8,
      childAspectRatio: 1,
      shrinkWrap: false,
    }),
    childRule: "multi",
    properties: [
      { path: "scrollDirection", label: "Direction", group: "layout", control: { kind: "select", options: opt(SCROLL_DIRECTIONS) } },
      { path: "crossAxisCount", label: "Columns", group: "layout", control: num(1, 1, true) },
      { path: "mainAxisSpacing", label: "Main spacing", group: "layout", control: num(0) },
      { path: "crossAxisSpacing", label: "Cross spacing", group: "layout", control: num(0) },
      { path: "childAspectRatio", label: "Child ratio", group: "size", control: num(0.01, 0.1) },
      { path: "padding", label: "Padding", group: "layout", control: { kind: "edgeInsets" }, optional: true, initial: ALL_8 },
      { path: "shrinkWrap", label: "Shrink wrap", group: "size", control: { kind: "boolean" } },
      { path: "data", label: "Builder data", group: "behavior", control: { kind: "dataset" }, optional: true, initial: SAMPLE_DATA },
    ],
    codegenKey: "GridView",
  },
  SlotContent: {
    type: "SlotContent",
    displayName: "Slot content",
    category: "component",
    description: "The widgets an instance puts into one named slot of its component.",
    icon: "Layers2",
    propsSchema: propsSchemas.SlotContent,
    defaultProps: () => ({ slot: "" }),
    childRule: "multi",
    allowedParents: ["ComponentInstance", "CustomWidget", "TextField", "ListTile"],
    properties: [],
    codegenKey: "SlotContent",
  },
  CustomWidget: {
    type: "CustomWidget",
    displayName: "Custom widget",
    category: "component",
    description: "A widget written in Dart. Its props are edited from the inspector; widget props are filled from the layers.",
    icon: "Code",
    propsSchema: propsSchemas.CustomWidget,
    defaultProps: () => ({ widgetId: "", values: {} }),
    // Children are `SlotContent` blocks, one per widget prop (see `customWidgetNodeProblems`).
    childRule: "multi",
    properties: [],
    codegenKey: "CustomWidget",
    collectReferences: (p) => ({ screenIds: [...new Set(navigationTargets(Object.values((p as { values: Record<string, unknown> }).values ?? {})))] }),
  },
  ComponentInstance: {
    type: "ComponentInstance",
    displayName: "Component",
    category: "component",
    description: "An instance of a reusable component. Parameters are edited from the instance inspector.",
    icon: "Component",
    propsSchema: propsSchemas.ComponentInstance,
    defaultProps: () => ({ componentId: "", overrides: {} }),
    // Children are the instance's content for the component's slot; what is allowed depends on the component (see `slotChildError`).
    childRule: "multi",
    properties: [],
    codegenKey: "ComponentInstance",
    collectReferences: (p) => ({ colorTokenIds: overrideColorRefs(p.overrides), screenIds: overrideScreenRefs(p.overrides) }),
  },
  Progress: {
    type: "Progress",
    displayName: "Progress",
    category: "basic",
    description: "A circular progress indicator; set a value for determinate progress.",
    icon: "CircleDot",
    propsSchema: propsSchemas.Progress,
    defaultProps: () => ({}),
    childRule: "none",
    properties: [
      { path: "value", label: "Value (0-1)", group: "behavior", control: num(0, 0.1), optional: true, initial: 0.5 },
      { path: "color", label: "Color", group: "style", control: { kind: "color" }, optional: true, initial: BLACK },
      { path: "backgroundColor", label: "Track color", group: "style", control: { kind: "color" }, optional: true, initial: BLACK },
    ],
    codegenKey: "Progress",
  },
  Badge: {
    type: "Badge",
    displayName: "Badge",
    category: "basic",
    description: "A small label, typically used for counts and statuses.",
    icon: "Square",
    propsSchema: propsSchemas.Badge,
    defaultProps: () => ({ label: "New" }),
    childRule: "none",
    properties: [
      { path: "label", label: "Label", group: "text", control: { kind: "text" } },
      { path: "color", label: "Background", group: "style", control: { kind: "color" }, optional: true, initial: PRIMARY },
      { path: "textColor", label: "Text color", group: "style", control: { kind: "color" }, optional: true, initial: WHITE },
    ],
    codegenKey: "Badge",
  },
  Chip: {
    type: "Chip",
    displayName: "Chip",
    category: "basic",
    description: "A compact selectable label with an optional action.",
    icon: "SeparatorHorizontal",
    propsSchema: propsSchemas.Chip,
    defaultProps: () => ({ label: "Chip", selected: false }),
    childRule: "none",
    properties: [
      { path: "label", label: "Label", group: "text", control: { kind: "text" } },
      { path: "selected", label: "Selected", group: "behavior", control: { kind: "boolean" } },
      { path: "onTap", label: "On tap", group: "behavior", control: { kind: "action", allow: "any" }, optional: true },
    ],
    codegenKey: "Chip",
  },
  Tooltip: {
    type: "Tooltip",
    displayName: "Tooltip",
    category: "basic",
    description: "Text shown on long press or hover of the message inside it.",
    icon: "TextCursorInput",
    propsSchema: propsSchemas.Tooltip,
    defaultProps: () => ({ message: "Helpful hint", text: "Hover me" }),
    childRule: "none",
    properties: [
      { path: "message", label: "Message", group: "text", control: { kind: "text" } },
      { path: "text", label: "Content", group: "text", control: { kind: "text" } },
    ],
    codegenKey: "Tooltip",
  },
  ExpansionTile: {
    type: "ExpansionTile",
    displayName: "Expansion tile",
    category: "layout",
    description: "A tile that expands to reveal its children.",
    icon: "List",
    propsSchema: propsSchemas.ExpansionTile,
    defaultProps: () => ({ title: "Details", initiallyExpanded: false }),
    childRule: "multi",
    properties: [
      { path: "title", label: "Title", group: "text", control: { kind: "text" } },
      { path: "initiallyExpanded", label: "Initially expanded", group: "behavior", control: { kind: "boolean" } },
    ],
    codegenKey: "ExpansionTile",
  },
  SearchBar: {
    type: "SearchBar",
    displayName: "Search bar",
    category: "basic",
    description: "A Material 3 search field.",
    icon: "Search",
    propsSchema: propsSchemas.SearchBar,
    defaultProps: () => ({ hintText: "Search", enabled: true }),
    childRule: "none",
    properties: [
      { path: "hintText", label: "Hint", group: "text", control: { kind: "text" } },
      { path: "enabled", label: "Enabled", group: "behavior", control: { kind: "boolean" } },
    ],
    codegenKey: "SearchBar",
  },
  PageView: {
    type: "PageView",
    displayName: "Page view",
    category: "layout",
    description: "A horizontal swipeable stack of pages.",
    icon: "Rows3",
    propsSchema: propsSchemas.PageView,
    defaultProps: () => ({ scrollDirection: "horizontal" as const, pageSnapping: true }),
    childRule: "multi",
    properties: [
      { path: "scrollDirection", label: "Direction", group: "layout", control: { kind: "select", options: opt(["horizontal", "vertical"]) } },
      { path: "pageSnapping", label: "Page snapping", group: "behavior", control: { kind: "boolean" } },
    ],
    codegenKey: "PageView",
  },
  TabBar: {
    type: "TabBar",
    displayName: "Tabs",
    category: "layout",
    description: "A tab bar with a swipable view of its children.",
    icon: "List",
    propsSchema: propsSchemas.TabBar,
    defaultProps: () => ({ tabs: ["Tab 1", "Tab 2"], scrollable: false }),
    childRule: "multi",
    properties: [
      { path: "scrollable", label: "Scrollable", group: "behavior", control: { kind: "boolean" } },
    ],
    codegenKey: "TabBar",
  },
  WebView: {
    type: "WebView",
    displayName: "Web view",
    category: "basic",
    description: "An in-app browser for a URL.",
    icon: "ImageIcon",
    propsSchema: propsSchemas.WebView,
    defaultProps: () => ({ url: "https://flutter.dev", javascriptMode: "unrestricted" as const }),
    childRule: "none",
    properties: [
      { path: "url", label: "URL", group: "behavior", control: { kind: "text" } },
      { path: "javascriptMode", label: "JavaScript", group: "behavior", control: { kind: "select", options: opt(["disabled", "unrestricted"]) } },
    ],
    codegenKey: "WebView",
  },
  VideoPlayer: {
    type: "VideoPlayer",
    displayName: "Video player",
    category: "basic",
    description: "Plays a network video.",
    icon: "Square",
    propsSchema: propsSchemas.VideoPlayer,
    defaultProps: () => ({ url: "https://flutter.github.io/assets-for-api-docs/assets/videos/butterfly.mp4", autoPlay: false, looping: false }),
    childRule: "none",
    properties: [
      { path: "url", label: "URL", group: "behavior", control: { kind: "text" } },
      { path: "autoPlay", label: "Auto play", group: "behavior", control: { kind: "boolean" } },
      { path: "looping", label: "Loop", group: "behavior", control: { kind: "boolean" } },
    ],
    codegenKey: "VideoPlayer",
  },
};

export const widgetRegistry = definitions;

export function getWidgetDefinition<T extends WidgetType>(type: T): WidgetDefinition<T> {
  return definitions[type] as unknown as WidgetDefinition<T>;
}

export function listWidgetDefinitions(): WidgetDefinition[] {
  return WIDGET_TYPES.map((t) => definitions[t] as unknown as WidgetDefinition);
}

/** Widgets the user can drop from the library (instances are inserted from the Components panel). */
export function listLibraryDefinitions(): WidgetDefinition[] {
  return listWidgetDefinitions().filter((d) => d.category !== "component");
}

export function findProperty(type: WidgetType, path: string): PropertyDescriptor | undefined {
  return definitions[type].properties.find((p) => p.path === path);
}
