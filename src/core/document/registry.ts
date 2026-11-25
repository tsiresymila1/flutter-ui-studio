import type { ZodType } from "zod";
import { ICON_NAMES } from "./icons";
import { propsSchemas, WIDGET_TYPES, type PropsMap, type WidgetType } from "./props";
import { ALIGNMENTS } from "./values";
import type { ColorValue, TextStyleProps } from "./values";

export type ChildRule = "none" | "single" | "multi";
export type WidgetCategory = "basic" | "layout" | "scroll";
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
  | { kind: "textStyleToken" };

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

const colorRefs = (c: ColorValue | undefined): string[] => (c && "tokenId" in c ? [c.tokenId] : []);

function styleRefs(style: TextStyleProps | undefined): Partial<NodeReferences> {
  if (!style) return {};
  return {
    colorTokenIds: colorRefs(style.color),
    textStyleTokenIds: style.tokenId ? [style.tokenId] : [],
  };
}

const MAIN_AXIS = ["start", "center", "end", "spaceBetween", "spaceAround", "spaceEvenly"];
const CROSS_AXIS = ["start", "center", "end", "stretch"];

function flexProperties(): PropertyDescriptor[] {
  return [
    { path: "mainAxisAlignment", label: "Main axis", group: "layout", control: { kind: "select", options: opt(MAIN_AXIS) } },
    { path: "crossAxisAlignment", label: "Cross axis", group: "layout", control: { kind: "select", options: opt(CROSS_AXIS) } },
    { path: "mainAxisSize", label: "Main size", group: "size", control: { kind: "select", options: opt(["min", "max"]) } },
    { path: "spacing", label: "Spacing", group: "layout", control: { kind: "number", min: 0, step: 1 } },
  ];
}

const flexDefaults = () => ({
  mainAxisAlignment: "start" as const,
  crossAxisAlignment: "center" as const,
  mainAxisSize: "max" as const,
  spacing: 0,
});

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
      { path: "style.fontSize", label: "Font size", group: "text", control: { kind: "number", min: 1, step: 1 }, optional: true, initial: 14 },
      {
        path: "style.fontWeight",
        label: "Weight",
        group: "text",
        control: { kind: "select", options: [100, 200, 300, 400, 500, 600, 700, 800, 900].map((v) => ({ value: v, label: String(v) })) },
        optional: true,
        initial: 400,
      },
      { path: "style.fontStyle", label: "Style", group: "text", control: { kind: "select", options: opt(["normal", "italic"]) }, optional: true, initial: "normal" },
      { path: "style.color", label: "Color", group: "style", control: { kind: "color" }, optional: true, initial: { hex: "#000000" } },
      { path: "style.height", label: "Line height", group: "text", control: { kind: "number", min: 0.1, step: 0.1 }, optional: true, initial: 1.2 },
      { path: "textAlign", label: "Align", group: "text", control: { kind: "select", options: opt(["left", "center", "right", "justify", "start", "end"]) }, optional: true, initial: "left" },
      { path: "maxLines", label: "Max lines", group: "behavior", control: { kind: "number", min: 1, step: 1, integer: true }, optional: true, initial: 1 },
      { path: "overflow", label: "Overflow", group: "behavior", control: { kind: "select", options: opt(["clip", "ellipsis", "fade"]) }, optional: true, initial: "ellipsis" },
    ],
    codegenKey: "Text",
    collectReferences: (p) => styleRefs(p.style),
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
      { path: "icon", label: "Icon", group: "style", control: { kind: "select", options: opt(ICON_NAMES) } },
      { path: "size", label: "Size", group: "size", control: { kind: "number", min: 1, step: 1 }, optional: true, initial: 24 },
      { path: "color", label: "Color", group: "style", control: { kind: "color" }, optional: true, initial: { hex: "#000000" } },
    ],
    codegenKey: "Icon",
    collectReferences: (p) => ({ colorTokenIds: colorRefs(p.color) }),
  },
  Button: {
    type: "Button",
    displayName: "Button",
    category: "basic",
    description: "Material button (elevated, filled, outlined, or text).",
    icon: "MousePointerClick",
    propsSchema: propsSchemas.Button,
    defaultProps: () => ({ label: "Button", variant: "elevated" as const, enabled: true }),
    childRule: "none",
    properties: [
      { path: "label", label: "Label", group: "text", control: { kind: "text" } },
      { path: "variant", label: "Variant", group: "style", control: { kind: "select", options: opt(["elevated", "filled", "outlined", "text"]) } },
      { path: "enabled", label: "Enabled", group: "behavior", control: { kind: "boolean" } },
    ],
    codegenKey: "Button",
  },
  Container: {
    type: "Container",
    displayName: "Container",
    category: "layout",
    description: "A box with optional size, padding, margin, alignment and decoration.",
    icon: "Square",
    propsSchema: propsSchemas.Container,
    defaultProps: () => ({ width: 100, height: 100, decoration: { color: { hex: "#E0E0E0" } } }),
    childRule: "single",
    properties: [
      { path: "width", label: "Width", group: "size", control: { kind: "dimension" }, optional: true, initial: 100 },
      { path: "height", label: "Height", group: "size", control: { kind: "dimension" }, optional: true, initial: 100 },
      { path: "padding", label: "Padding", group: "layout", control: { kind: "edgeInsets" }, optional: true, initial: { top: 8, right: 8, bottom: 8, left: 8 } },
      { path: "margin", label: "Margin", group: "layout", control: { kind: "edgeInsets" }, optional: true, initial: { top: 8, right: 8, bottom: 8, left: 8 } },
      { path: "alignment", label: "Alignment", group: "layout", control: { kind: "select", options: opt(ALIGNMENTS) }, optional: true, initial: "center" },
      { path: "decoration.color", label: "Background", group: "style", control: { kind: "color" }, optional: true, initial: { hex: "#E0E0E0" } },
      { path: "decoration.borderRadius", label: "Radius", group: "style", control: { kind: "number", min: 0, step: 1 }, optional: true, initial: 8 },
    ],
    codegenKey: "Container",
    collectReferences: (p) => ({
      colorTokenIds: [
        ...colorRefs(p.decoration?.color),
        ...colorRefs(p.decoration?.border?.color),
        ...(p.decoration?.boxShadow ?? []).flatMap((s) => colorRefs(s.color)),
      ],
    }),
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
    defaultProps: () => ({ padding: { top: 8, right: 8, bottom: 8, left: 8 } }),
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
    properties: [],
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
    properties: [{ path: "alignment", label: "Alignment", group: "layout", control: { kind: "select", options: opt(ALIGNMENTS) } }],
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
      { path: "left", label: "Left", group: "layout", control: { kind: "number", step: 1 }, optional: true, initial: 0 },
      { path: "top", label: "Top", group: "layout", control: { kind: "number", step: 1 }, optional: true, initial: 0 },
      { path: "right", label: "Right", group: "layout", control: { kind: "number", step: 1 }, optional: true, initial: 0 },
      { path: "bottom", label: "Bottom", group: "layout", control: { kind: "number", step: 1 }, optional: true, initial: 0 },
      { path: "width", label: "Width", group: "size", control: { kind: "number", min: 0, step: 1 }, optional: true, initial: 100 },
      { path: "height", label: "Height", group: "size", control: { kind: "number", min: 0, step: 1 }, optional: true, initial: 100 },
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
    properties: [{ path: "flex", label: "Flex", group: "layout", control: { kind: "number", min: 1, step: 1, integer: true } }],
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
      { path: "flex", label: "Flex", group: "layout", control: { kind: "number", min: 1, step: 1, integer: true } },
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
    properties: [{ path: "flex", label: "Flex", group: "layout", control: { kind: "number", min: 1, step: 1, integer: true } }],
    codegenKey: "Spacer",
  },
};

export const widgetRegistry = definitions;

export function getWidgetDefinition<T extends WidgetType>(type: T): WidgetDefinition<T> {
  return definitions[type] as unknown as WidgetDefinition<T>;
}

export function listWidgetDefinitions(): WidgetDefinition[] {
  return WIDGET_TYPES.map((t) => definitions[t] as unknown as WidgetDefinition);
}
