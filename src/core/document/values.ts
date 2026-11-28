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

/** Material 3 `ColorScheme` roles a widget color can follow (`Theme.of(context).colorScheme.<role>` in Dart). */
export const COLOR_ROLES = [
  "primary",
  "onPrimary",
  "primaryContainer",
  "onPrimaryContainer",
  "secondary",
  "onSecondary",
  "secondaryContainer",
  "onSecondaryContainer",
  "tertiary",
  "onTertiary",
  "tertiaryContainer",
  "onTertiaryContainer",
  "error",
  "onError",
  "errorContainer",
  "onErrorContainer",
  "surface",
  "onSurface",
  "onSurfaceVariant",
  "surfaceContainerLowest",
  "surfaceContainerLow",
  "surfaceContainer",
  "surfaceContainerHigh",
  "surfaceContainerHighest",
  "outline",
  "outlineVariant",
  "inverseSurface",
  "onInverseSurface",
  "inversePrimary",
] as const;
export const colorRoleSchema = z.enum(COLOR_ROLES);
export type ColorRole = z.infer<typeof colorRoleSchema>;

/**
 * Literal color, a reference to `theme.colors[].id`, or a `ColorScheme` role that follows the app theme (seed color,
 * light/dark). A node never copies a token's or role's value.
 */
export const colorValueSchema = z.union([
  z.strictObject({ hex: hexColorSchema }),
  z.strictObject({ tokenId: nonEmpty }),
  z.strictObject({ role: colorRoleSchema }),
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
  wordSpacing: z.number().optional(),
  decoration: z.enum(["none", "underline", "overline", "lineThrough"]).optional(),
  fontFamily: nonEmpty.max(100).optional(),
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

export const borderSideSchema = z.strictObject({ width: nonNegative, color: colorValueSchema });
export type BorderSide = z.infer<typeof borderSideSchema>;

/** Uniform radius, or one radius per corner (`BorderRadius.only`). */
export const radiusSchema = z.union([
  nonNegative,
  z.strictObject({ topLeft: nonNegative, topRight: nonNegative, bottomRight: nonNegative, bottomLeft: nonNegative }),
]);
export type Radius = z.infer<typeof radiusSchema>;

/** Two-stop `LinearGradient`. */
export const gradientSchema = z
  .strictObject({
    /** `linear` (default) goes from `begin` to `end`; `radial` and `sweep` are centered on `begin`. */
    kind: z.enum(["linear", "radial", "sweep"]).optional(),
    from: colorValueSchema,
    to: colorValueSchema,
    begin: alignmentSchema,
    end: alignmentSchema,
    /** Radial only: fraction of the shortest side (Flutter default 0.5). */
    radius: z.number().positive().optional(),
  })
  .refine((g) => g.radius === undefined || g.kind === "radial", { message: "radius only applies to radial gradients", path: ["radius"] });
export type Gradient = z.infer<typeof gradientSchema>;

export const boxDecorationSchema = z
  .strictObject({
    color: colorValueSchema.optional(),
    gradient: gradientSchema.optional(),
    border: borderSideSchema.optional(),
    /** Different border per side (`Border(top:, …)`); replaces `border`. */
    borderSides: z.strictObject({ top: borderSideSchema.optional(), right: borderSideSchema.optional(), bottom: borderSideSchema.optional(), left: borderSideSchema.optional() }).optional(),
    borderRadius: radiusSchema.optional(),
    shape: z.enum(["rectangle", "circle"]).optional(),
    boxShadow: z.array(shadowSchema).optional(),
  })
  // Flutter asserts this in the BoxDecoration constructor.
  .refine((d) => !(d.shape === "circle" && d.borderRadius !== undefined), {
    message: "borderRadius cannot be combined with shape: circle",
    path: ["borderRadius"],
  })
  .refine((d) => !(d.border && d.borderSides), { message: "Use either a uniform border or per-side borders", path: ["borderSides"] })
  // Flutter asserts: a borderRadius needs a uniform Border, and BoxShape.circle too.
  .refine((d) => !(d.borderSides && d.borderRadius !== undefined), { message: "borderRadius needs a uniform border; remove the per-side borders or the radius", path: ["borderSides"] })
  .refine((d) => !(d.borderSides && d.shape === "circle"), { message: "per-side borders cannot be combined with shape: circle", path: ["borderSides"] });
export type BoxDecoration = z.infer<typeof boxDecorationSchema>;

export const clipBehaviorSchema = z.enum(["none", "hardEdge", "antiAlias", "antiAliasWithSaveLayer"]);
export type ClipBehavior = z.infer<typeof clipBehaviorSchema>;

export const scrollDirectionSchema = z.enum(["vertical", "horizontal"]);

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

/* ------------------------------------------------------------------ actions */

import { flowActionSchema, type FlowAction } from "./flow-model";
import { functionNameSchema, jsonPathSchema } from "./names";
export { DART_FUNCTION_NAME, functionNameError } from "./names";

/** What happens when the user acts on a widget. Always data, never code: the export turns it into Dart. */
/** A literal passed to a called function. */
export const actionArgSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("null") }),
  z.strictObject({ type: z.literal("string"), value: z.string() }),
  z.strictObject({ type: z.literal("number"), value: z.number().finite() }),
  z.strictObject({ type: z.literal("boolean"), value: z.boolean() }),
  /** The current value of a state variable, read when the action runs. */
  z.strictObject({ type: z.literal("variable"), variableId: z.string().min(1) }),
]);
export type ActionArg = z.infer<typeof actionArgSchema>;

export const callActionSchema = z.strictObject({
  type: z.literal("call"),
  name: functionNameSchema,
  /** Literal arguments, passed after the event value (if the widget gives one). */
  args: z.array(actionArgSchema).max(4).optional(),
});
/** Widgets whose `onChanged`/`onSubmitted` only take a function call or a flow. */
export const eventActionSchema = z.union([callActionSchema, flowActionSchema]);
export type { FlowAction };
export * from "./flow-model";

const plainActionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("navigate"),
    screenId: z.string().min(1),
    mode: z.enum(["push", "replace"]),
    /** Values for the `:param` segments of the target screen's route (may use `{{field}}` inside a list item). */
    params: z.record(z.string(), z.string()).optional(),
  }),
  z.strictObject({ type: z.literal("back") }),
  /** Writes a literal to a state variable (the `setState` equivalent). The literal must match the variable's type. */
  z.strictObject({ type: z.literal("set"), variableId: z.string().min(1), value: z.union([z.string(), z.number().finite(), z.boolean()]) }),
  callActionSchema,
]);
/** A plain action, or a flow (a node graph; the first version's step list is still accepted and converted). */
export const actionSchema = z.union([plainActionSchema, flowActionSchema]);
export type Action = z.infer<typeof actionSchema>;
export type CallAction = z.infer<typeof callActionSchema>;

/** App-level Material theme: becomes `ThemeData`/`ColorScheme.fromSeed` in the exported app. */
export const roleOverridesSchema = z.partialRecord(colorRoleSchema, hexColorSchema);
export const appThemeSchema = z.strictObject({
  /** The light seed; the dark scheme uses it too unless `dark.seedColor` is set. */
  seedColor: hexColorSchema,
  themeMode: z.enum(["light", "dark", "system"]),
  useMaterial3: z.boolean(),
  fontFamily: z.string().min(1).optional(),
  /** Individual `ColorScheme` roles replaced in the light scheme (`ColorScheme.fromSeed(...).copyWith(...)`). */
  lightOverrides: roleOverridesSchema.optional(),
  dark: z.strictObject({ seedColor: hexColorSchema.optional(), overrides: roleOverridesSchema.optional() }).optional(),
  /** A global yes/no variable that switches the app to dark mode at run time (`themeMode` then follows it). */
  themeModeVariableId: z.string().min(1).optional(),
});

/* ------------------------------------------------------------ sample data */

export const DATA_FIELD_PATTERN = /^[a-z][A-Za-z0-9]*$/;
/** `{{field}}` placeholders in the text of a list/grid item template. */
export const PLACEHOLDER_PATTERN = /\{\{\s*([a-z][A-Za-z0-9]*)\s*\}\}/g;

/**
 * Sample rows for a `ListView`/`GridView`: its first child becomes the item template (`ListView.builder`),
 * repeated once per row, with `{{field}}` placeholders replaced by the row's values.
 */
/** Where the rows of a list come from at run time instead of the sample rows: a JSON variable holding a list. */
export const dataSourceSchema = z.strictObject({
  variableId: z.string().min(1),
  /** Path to the list inside the JSON (`data.items`); empty = the variable itself is the list. */
  path: jsonPathSchema.optional(),
  /** JSON path of each field inside one item (defaults to the field's own name). */
  keys: z.record(z.string().regex(DATA_FIELD_PATTERN), jsonPathSchema).optional(),
});
export type DataSource = z.infer<typeof dataSourceSchema>;

export const dataSetSchema = z
  .strictObject({
    /** Run-time rows from a JSON variable; the sample rows below are what the canvas shows. */
    source: dataSourceSchema.optional(),
    fields: z.array(z.string().regex(DATA_FIELD_PATTERN, "Field names use lowerCamelCase: a lowercase letter then letters and digits")).min(1).max(8),
    rows: z.array(z.array(z.string())).max(50),
  })
  .refine((d) => new Set(d.fields).size === d.fields.length, { message: "Field names must be unique", path: ["fields"] })
  .refine((d) => d.rows.every((r) => r.length === d.fields.length), { message: "Every row needs one value per field", path: ["rows"] });
export type DataSet = z.infer<typeof dataSetSchema>;

/** Replaces `{{field}}` placeholders with the row's values; unknown fields stay as written. */
export function fillPlaceholders(text: string, row: Readonly<Record<string, string>> | undefined): string {
  if (!row) return text;
  return text.replace(PLACEHOLDER_PATTERN, (whole, field: string) => (field in row ? row[field] : whole));
}

/** Row `index` of a data set as `{ field: value }`. */
export function dataRow(data: DataSet, index: number): Record<string, string> {
  return Object.fromEntries(data.fields.map((f, i) => [f, data.rows[index]?.[i] ?? ""]));
}

/* ------------------------------------------------------------------ routes */

/** go_router path of a screen: `/`, `/login`, `/settings/profile` (no parameters or query). */
export const ROUTE_PATTERN = /^\/$|^(\/(:[a-z][A-Za-z0-9]*|[A-Za-z0-9_-]+))+$/;
/** Names of the `:param` segments of a route (`/product/:id` → `["id"]`). */
export const routeParams = (route: string): string[] => route.split("/").filter((s) => s.startsWith(":")).map((s) => s.slice(1));
export const routeSchema = z
  .string()
  .regex(ROUTE_PATTERN, "Use a path like /login, /settings/profile or /product/:id (letters, digits, - and _; parameters are lowerCamelCase)")
  .refine((r) => new Set(routeParams(r)).size === routeParams(r).length, { message: "A route parameter name can only appear once" });
