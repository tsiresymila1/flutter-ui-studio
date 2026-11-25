import { z } from "zod";

const nonNegative = z.number().min(0);
const nonEmpty = z.string().min(1);

/** Logical pixels, or `"infinity"` for `double.infinity`. */
export const dimensionSchema = z.union([nonNegative, z.literal("infinity")]);
export type Dimension = z.infer<typeof dimensionSchema>;

export const edgeInsetsSchema = z.strictObject({
  top: nonNegative,
  right: nonNegative,
  bottom: nonNegative,
  left: nonNegative,
});
export type EdgeInsets = z.infer<typeof edgeInsetsSchema>;

export const hexColorSchema = z
  .string()
  .regex(/^#(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/, "expected #RRGGBB or #AARRGGBB");

/** Literal color, or a reference to `theme.colors[].id`. A node never copies a token's value. */
export const colorValueSchema = z.union([
  z.strictObject({ hex: hexColorSchema }),
  z.strictObject({ tokenId: nonEmpty }),
]);
export type ColorValue = z.infer<typeof colorValueSchema>;

export const ALIGNMENTS = [
  "topLeft",
  "topCenter",
  "topRight",
  "centerLeft",
  "center",
  "centerRight",
  "bottomLeft",
  "bottomCenter",
  "bottomRight",
] as const;
export const alignmentSchema = z.enum(ALIGNMENTS);
export type Alignment = z.infer<typeof alignmentSchema>;

export const FONT_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const;
export const fontWeightSchema = z.union([
  z.literal(100),
  z.literal(200),
  z.literal(300),
  z.literal(400),
  z.literal(500),
  z.literal(600),
  z.literal(700),
  z.literal(800),
  z.literal(900),
]);

/** Explicit fields override the referenced `theme.textStyles[tokenId]`. */
export const textStyleSchema = z.strictObject({
  tokenId: nonEmpty.optional(),
  fontSize: z.number().positive().optional(),
  fontWeight: fontWeightSchema.optional(),
  fontStyle: z.enum(["normal", "italic"]).optional(),
  color: colorValueSchema.optional(),
  height: z.number().positive().optional(),
  letterSpacing: z.number().optional(),
});
export type TextStyleProps = z.infer<typeof textStyleSchema>;

export const shadowSchema = z.strictObject({
  color: colorValueSchema,
  offsetX: z.number(),
  offsetY: z.number(),
  blurRadius: nonNegative,
  spreadRadius: z.number(),
});
export type Shadow = z.infer<typeof shadowSchema>;

export const boxDecorationSchema = z.strictObject({
  color: colorValueSchema.optional(),
  border: z.strictObject({ width: nonNegative, color: colorValueSchema }).optional(),
  borderRadius: nonNegative.optional(),
  boxShadow: z.array(shadowSchema).optional(),
});
export type BoxDecoration = z.infer<typeof boxDecorationSchema>;

export const mainAxisAlignmentSchema = z.enum([
  "start",
  "center",
  "end",
  "spaceBetween",
  "spaceAround",
  "spaceEvenly",
]);
export const crossAxisAlignmentSchema = z.enum(["start", "center", "end", "stretch"]);
export type MainAxisAlignment = z.infer<typeof mainAxisAlignmentSchema>;
export type CrossAxisAlignment = z.infer<typeof crossAxisAlignmentSchema>;
