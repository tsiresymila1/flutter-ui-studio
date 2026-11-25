import { z } from "zod";
import { iconNameSchema } from "./icons";
import {
  alignmentSchema,
  boxDecorationSchema,
  colorValueSchema,
  crossAxisAlignmentSchema,
  dimensionSchema,
  edgeInsetsSchema,
  mainAxisAlignmentSchema,
  textStyleSchema,
} from "./values";

export const textPropsSchema = z.strictObject({
  text: z.string(),
  style: textStyleSchema.optional(),
  textAlign: z.enum(["left", "center", "right", "justify", "start", "end"]).optional(),
  maxLines: z.number().int().min(1).optional(),
  overflow: z.enum(["clip", "ellipsis", "fade"]).optional(),
});

export const iconPropsSchema = z.strictObject({
  icon: iconNameSchema,
  size: z.number().positive().optional(),
  color: colorValueSchema.optional(),
});

export const buttonPropsSchema = z.strictObject({
  label: z.string(),
  variant: z.enum(["elevated", "filled", "outlined", "text"]),
  enabled: z.boolean(),
});

export const containerPropsSchema = z.strictObject({
  width: dimensionSchema.optional(),
  height: dimensionSchema.optional(),
  padding: edgeInsetsSchema.optional(),
  margin: edgeInsetsSchema.optional(),
  alignment: alignmentSchema.optional(),
  decoration: boxDecorationSchema.optional(),
});

export const flexPropsSchema = z.strictObject({
  mainAxisAlignment: mainAxisAlignmentSchema,
  crossAxisAlignment: crossAxisAlignmentSchema,
  mainAxisSize: z.enum(["min", "max"]),
  spacing: z.number().min(0),
});

export const paddingPropsSchema = z.strictObject({ padding: edgeInsetsSchema });

export const sizedBoxPropsSchema = z.strictObject({
  width: dimensionSchema.optional(),
  height: dimensionSchema.optional(),
});

export const centerPropsSchema = z.strictObject({});
export const alignPropsSchema = z.strictObject({ alignment: alignmentSchema });
export const stackPropsSchema = z.strictObject({
  alignment: alignmentSchema,
  fit: z.enum(["loose", "expand"]),
});
export const positionedPropsSchema = z.strictObject({
  left: z.number().optional(),
  top: z.number().optional(),
  right: z.number().optional(),
  bottom: z.number().optional(),
  width: z.number().min(0).optional(),
  height: z.number().min(0).optional(),
});
const flex = z.number().int().min(1);
export const expandedPropsSchema = z.strictObject({ flex });
export const flexiblePropsSchema = z.strictObject({ flex, fit: z.enum(["loose", "tight"]) });
export const spacerPropsSchema = z.strictObject({ flex });

/**
 * Every implemented widget. Adding a widget = one schema here + one registry entry.
 * Widget types not listed (see docs/EDITOR_MODEL.md tier 2) parse as `Unsupported` until implemented.
 */
export const propsSchemas = {
  Text: textPropsSchema,
  Icon: iconPropsSchema,
  Button: buttonPropsSchema,
  Container: containerPropsSchema,
  Row: flexPropsSchema,
  Column: flexPropsSchema,
  Padding: paddingPropsSchema,
  SizedBox: sizedBoxPropsSchema,
  Center: centerPropsSchema,
  Align: alignPropsSchema,
  Stack: stackPropsSchema,
  Positioned: positionedPropsSchema,
  Expanded: expandedPropsSchema,
  Flexible: flexiblePropsSchema,
  Spacer: spacerPropsSchema,
} as const;

export type WidgetType = keyof typeof propsSchemas;
export type PropsMap = { [K in WidgetType]: z.infer<(typeof propsSchemas)[K]> };

export type TextProps = PropsMap["Text"];
export type IconProps = PropsMap["Icon"];
export type ButtonProps = PropsMap["Button"];
export type ContainerProps = PropsMap["Container"];
export type FlexProps = PropsMap["Row"];
export type PaddingProps = PropsMap["Padding"];
export type SizedBoxProps = PropsMap["SizedBox"];

export const WIDGET_TYPES = Object.keys(propsSchemas) as WidgetType[];

export function isWidgetType(value: string): value is WidgetType {
  return Object.prototype.hasOwnProperty.call(propsSchemas, value);
}
