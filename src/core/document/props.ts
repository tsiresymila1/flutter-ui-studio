import { z } from "zod";
import { iconNameSchema } from "./icons";
import {
  actionSchema,
  dataSetSchema,
  alignmentSchema,
  eventActionSchema,
  borderSideSchema,
  boxDecorationSchema,
  clipBehaviorSchema,
  colorValueSchema,
  crossAxisAlignmentSchema,
  dimensionSchema,
  edgeInsetsSchema,
  fontWeightSchema,
  mainAxisAlignmentSchema,
  radiusSchema,
  scrollDirectionSchema,
  textStyleSchema,
} from "./values";

const nonNegative = z.number().min(0);

export const textPropsSchema = z.strictObject({
  /** Wraps the widget in a `GestureDetector` that runs this action. */
  onTap: actionSchema.optional(),
  text: z.string(),
  style: textStyleSchema.optional(),
  textAlign: z.enum(["left", "center", "right", "justify", "start", "end"]).optional(),
  maxLines: z.number().int().min(1).optional(),
  overflow: z.enum(["clip", "ellipsis", "fade"]).optional(),
  softWrap: z.boolean().optional(),
  semanticsLabel: z.string().optional(),
});

export const iconPropsSchema = z.strictObject({
  /** Wraps the widget in a `GestureDetector` that runs this action. */
  onTap: actionSchema.optional(),
  icon: iconNameSchema,
  size: z.number().positive().optional(),
  color: colorValueSchema.optional(),
  semanticLabel: z.string().optional(),
});

export const buttonPropsSchema = z.strictObject({
  label: z.string(),
  variant: z.enum(["elevated", "filled", "outlined", "text"]),
  enabled: z.boolean(),
  /** Runs when the button is pressed (ignored while disabled). */
  onPressed: actionSchema.optional(),
  /** Leading icon (`ElevatedButton.icon` & co). */
  icon: iconNameSchema.optional(),
  iconSize: z.number().positive().optional(),
  iconColor: colorValueSchema.optional(),
  /** `ButtonStyle` overrides, emitted through `Button.styleFrom`. */
  backgroundColor: colorValueSchema.optional(),
  foregroundColor: colorValueSchema.optional(),
  borderRadius: nonNegative.optional(),
  elevation: nonNegative.optional(),
  padding: edgeInsetsSchema.optional(),
  minWidth: dimensionSchema.optional(),
  minHeight: dimensionSchema.optional(),
  side: borderSideSchema.optional(),
  fontSize: z.number().positive().optional(),
  fontWeight: fontWeightSchema.optional(),
});

export const boxConstraintsSchema = z.strictObject({
  minWidth: dimensionSchema.optional(),
  maxWidth: dimensionSchema.optional(),
  minHeight: dimensionSchema.optional(),
  maxHeight: dimensionSchema.optional(),
});
export type BoxConstraintsProps = z.infer<typeof boxConstraintsSchema>;

export const containerPropsSchema = z
  .strictObject({
    /** Wraps the widget in a `GestureDetector` that runs this action. */
    onTap: actionSchema.optional(),
    width: dimensionSchema.optional(),
    height: dimensionSchema.optional(),
    constraints: boxConstraintsSchema.optional(),
    padding: edgeInsetsSchema.optional(),
    margin: edgeInsetsSchema.optional(),
    alignment: alignmentSchema.optional(),
    decoration: boxDecorationSchema.optional(),
    clipBehavior: clipBehaviorSchema.optional(),
  })
  // Flutter asserts `decoration != null || clipBehavior == Clip.none`.
  .refine((p) => p.clipBehavior === undefined || p.clipBehavior === "none" || p.decoration !== undefined, {
    message: "clipBehavior needs a decoration",
    path: ["clipBehavior"],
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

export const centerPropsSchema = z.strictObject({
  widthFactor: nonNegative.optional(),
  heightFactor: nonNegative.optional(),
});
export const alignPropsSchema = z.strictObject({
  alignment: alignmentSchema,
  widthFactor: nonNegative.optional(),
  heightFactor: nonNegative.optional(),
});
export const stackPropsSchema = z.strictObject({
  alignment: alignmentSchema,
  fit: z.enum(["loose", "expand"]),
  clipBehavior: clipBehaviorSchema.optional(),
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

export const dividerPropsSchema = z.strictObject({
  thickness: nonNegative.optional(),
  /** Total vertical space the divider occupies (`Divider.height`). */
  height: nonNegative.optional(),
  indent: nonNegative.optional(),
  endIndent: nonNegative.optional(),
  color: colorValueSchema.optional(),
});

export const iconButtonPropsSchema = z.strictObject({
  icon: iconNameSchema,
  variant: z.enum(["standard", "filled", "filledTonal", "outlined"]),
  size: z.number().positive().optional(),
  color: colorValueSchema.optional(),
  tooltip: z.string().optional(),
  enabled: z.boolean(),
  onPressed: actionSchema.optional(),
});

export const KEYBOARD_TYPES = ["text", "multiline", "number", "phone", "email", "url"] as const;

export const textFieldPropsSchema = z
  .strictObject({
    labelText: z.string().optional(),
    hintText: z.string().optional(),
    helperText: z.string().optional(),
    errorText: z.string().optional(),
    prefixIcon: iconNameSchema.optional(),
    prefixIconColor: colorValueSchema.optional(),
    prefixIconSize: z.number().positive().optional(),
    suffixIcon: iconNameSchema.optional(),
    suffixIconColor: colorValueSchema.optional(),
    suffixIconSize: z.number().positive().optional(),
    border: z.enum(["outline", "underline", "none"]),
    filled: z.boolean(),
    fillColor: colorValueSchema.optional(),
    obscureText: z.boolean(),
    enabled: z.boolean(),
    keyboardType: z.enum(KEYBOARD_TYPES).optional(),
    minLines: z.number().int().min(1).optional(),
    maxLines: z.number().int().min(1).optional(),
    textAlign: z.enum(["left", "center", "right", "start", "end"]).optional(),
    /** Two-way binding to a state variable (its `initial` replaces the static value; see `BINDING_TYPES`). */
    valueVariable: z.string().min(1).optional(),
    /** Style of the typed text, of the floating label and of the hint (theme style and/or explicit fields). */
    textStyle: textStyleSchema.optional(),
    labelStyle: textStyleSchema.optional(),
    hintStyle: textStyleSchema.optional(),
    /** Rules checked while the user types (after the first edit) and by the Validate form block. */
    validation: z
      .strictObject({
        required: z.boolean().optional(),
        minLength: z.number().int().min(1).max(1000).optional(),
        email: z.boolean().optional(),
        /** Shown instead of the built-in message of the rule that fails. */
        message: z.string().min(1).max(120).optional(),
      })
      .optional(),
    /** Called with the new text on every edit / when the user submits. */
    onChanged: eventActionSchema.optional(),
    onSubmitted: eventActionSchema.optional(),
  })
  // Flutter asserts both in the TextField constructor.
  .refine((p) => !p.obscureText || (p.maxLines ?? 1) === 1, { message: "obscureText requires maxLines: 1", path: ["maxLines"] })
  .refine((p) => p.minLines === undefined || p.maxLines === undefined || p.minLines <= p.maxLines, {
    message: "minLines cannot exceed maxLines",
    path: ["minLines"],
  });

export const checkboxPropsSchema = z.strictObject({
  value: z.boolean(),
  valueVariable: z.string().min(1).optional(),
  enabled: z.boolean(),
  activeColor: colorValueSchema.optional(),
  /** Called with the new value. */
  onChanged: eventActionSchema.optional(),
});
export const listTilePropsSchema = z.strictObject({
  title: z.string(),
  subtitle: z.string().optional(),
  leadingIcon: iconNameSchema.optional(),
  trailingIcon: iconNameSchema.optional(),
  iconColor: colorValueSchema.optional(),
  dense: z.boolean(),
  enabled: z.boolean(),
  onTap: actionSchema.optional(),
});

export const radioGroupPropsSchema = z
  .strictObject({
    options: z.array(z.string().min(1)).min(2).max(10),
    /** Index of the selected option. */
    selected: z.number().int().min(0),
    valueVariable: z.string().min(1).optional(),
    activeColor: colorValueSchema.optional(),
    enabled: z.boolean(),
    onChanged: eventActionSchema.optional(),
  })
  .refine((p) => p.selected < p.options.length, { message: "selected must point at an option", path: ["selected"] })
  // `RadioGroup` identifies options by their value, so two equal labels would select both.
  .refine((p) => new Set(p.options).size === p.options.length, { message: "Options must be different from each other", path: ["options"] });

export const sliderPropsSchema = z
  .strictObject({
    value: z.number(),
    valueVariable: z.string().min(1).optional(),
    min: z.number(),
    max: z.number(),
    divisions: z.number().int().min(1).optional(),
    activeColor: colorValueSchema.optional(),
    enabled: z.boolean(),
    onChanged: eventActionSchema.optional(),
  })
  // Flutter asserts `min <= max` and `min <= value <= max` in the Slider constructor.
  .refine((p) => p.min <= p.max, { message: "min cannot exceed max", path: ["min"] })
  .refine((p) => p.value >= p.min && p.value <= p.max, { message: "value must be between min and max", path: ["value"] });

export const switchPropsSchema = z.strictObject({
  value: z.boolean(),
  valueVariable: z.string().min(1).optional(),
  enabled: z.boolean(),
  activeColor: colorValueSchema.optional(),
  /** Called with the new value. */
  onChanged: eventActionSchema.optional(),
});

export const cardPropsSchema = z.strictObject({
  /** Wraps the widget in a `GestureDetector` that runs this action. */
  onTap: actionSchema.optional(),
  elevation: nonNegative.optional(),
  color: colorValueSchema.optional(),
  margin: edgeInsetsSchema.optional(),
  borderRadius: radiusSchema.optional(),
  clipBehavior: clipBehaviorSchema.optional(),
});
export const opacityPropsSchema = z.strictObject({ opacity: z.number().min(0).max(1) });
export const BOX_FITS = ["cover", "contain", "fill", "fitWidth", "fitHeight", "none", "scaleDown"] as const;
export const IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;

/** `Image.asset` (an imported asset, by id) or `Image.network` (a URL); with neither, the canvas and export use a placeholder. */
export const imagePropsSchema = z
  .strictObject({
    onTap: actionSchema.optional(),
    asset: z.string().min(1).optional(),
    url: z.string().regex(/^https?:\/\/\S+$/, "Use an http(s) URL").optional(),
    fit: z.enum(BOX_FITS),
    width: dimensionSchema.optional(),
    height: dimensionSchema.optional(),
    borderRadius: radiusSchema.optional(),
    semanticLabel: z.string().optional(),
  })
  .refine((p) => !(p.asset && p.url), { message: "Choose an asset or a URL, not both", path: ["url"] });

export const aspectRatioPropsSchema = z.strictObject({ aspectRatio: z.number().positive() });

const wrapAlignment = z.enum(["start", "center", "end", "spaceBetween", "spaceAround", "spaceEvenly"]);
export const wrapPropsSchema = z.strictObject({
  direction: scrollDirectionSchema,
  alignment: wrapAlignment,
  runAlignment: wrapAlignment,
  crossAxisAlignment: z.enum(["start", "center", "end"]),
  spacing: nonNegative,
  runSpacing: nonNegative,
});

export const asyncBuilderPropsSchema = z.strictObject({
  statusVariableId: z.string(),
  dataVariableId: z.string(),
  errorVariableId: z.string().min(1).optional(),
  loadingText: z.string().max(120),
  errorText: z.string().max(120),
});
export const listViewPropsSchema = z.strictObject({
  scrollDirection: scrollDirectionSchema,
  padding: edgeInsetsSchema.optional(),
  shrinkWrap: z.boolean(),
  /** Gap between items; exported as `SizedBox` separators (or `ListView.separated`). */
  itemSpacing: nonNegative,
  /** Sample rows: the first child is repeated per row (`ListView.builder`). */
  data: dataSetSchema.optional(),
});
export const singleChildScrollViewPropsSchema = z.strictObject({
  scrollDirection: scrollDirectionSchema,
  padding: edgeInsetsSchema.optional(),
});
export const progressPropsSchema = z.strictObject({
  value: z.number().min(0).max(1).optional(),
  color: colorValueSchema.optional(),
  backgroundColor: colorValueSchema.optional(),
});
export const badgePropsSchema = z.strictObject({
  label: z.string().max(60),
  color: colorValueSchema.optional(),
  textColor: colorValueSchema.optional(),
});
export const chipPropsSchema = z.strictObject({
  label: z.string().max(60),
  selected: z.boolean(),
  onTap: actionSchema.optional(),
});
export const tooltipPropsSchema = z.strictObject({ message: z.string().max(160), text: z.string() });
export const expansionTilePropsSchema = z.strictObject({ title: z.string().max(80), initiallyExpanded: z.boolean() });
export const searchBarPropsSchema = z.strictObject({ hintText: z.string().max(80), enabled: z.boolean() });

export const pageViewPropsSchema = z.strictObject({
  /** Page transition effect. */
  scrollDirection: scrollDirectionSchema,
  pageSnapping: z.boolean(),
});
export const tabBarPropsSchema = z.strictObject({
  tabs: z.array(z.string().min(1).max(40)).min(1).max(8),
  scrollable: z.boolean(),
});
export const webViewPropsSchema = z.strictObject({
  url: z.string().min(1).max(2000),
  javascriptMode: z.enum(["disabled", "unrestricted"]),
});
export const videoPlayerPropsSchema = z.strictObject({
  url: z.string().min(1).max(2000),
  autoPlay: z.boolean(),
  looping: z.boolean(),
});

export const gridViewPropsSchema = z.strictObject({
  scrollDirection: scrollDirectionSchema,
  crossAxisCount: z.number().int().min(1),
  mainAxisSpacing: nonNegative,
  crossAxisSpacing: nonNegative,
  childAspectRatio: z.number().positive(),
  padding: edgeInsetsSchema.optional(),
  shrinkWrap: z.boolean(),
  /** Sample rows: the first child is repeated per row (`GridView.builder`). */
  data: dataSetSchema.optional(),
});

/**
 * JSON value (override payloads). Typed as `unknown` on purpose: the recursive JSON type makes immer's
 * `Draft<ProjectDocument>` explode. Runtime validation is still `z.json()`.
 */
export const jsonValueSchema = z.json() as unknown as z.ZodType<unknown>;
/** Direct child of a component instance: the widgets it contains go into the component's named slot `slot`. */
export const slotContentPropsSchema = z.strictObject({ slot: z.string().min(1) });
/** An instance of a custom widget: `values` are its non-widget props; widget props are `SlotContent` children. */
export const customWidgetPropsSchema = z.strictObject({
  widgetId: z.string().min(1),
  values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null(), actionSchema])),
});
export const componentInstancePropsSchema = z.strictObject({
  componentId: z.string().min(1),
  /** Keyed by `ComponentDefinition.exposedProps[].key`. Validated against the target prop at layer 3. */
  overrides: z.record(z.string(), jsonValueSchema),
  /** Key of one of the component's variants; unset means the default values. */
  variant: z.string().min(1).optional(),
});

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
  Divider: dividerPropsSchema,
  Image: imagePropsSchema,
  IconButton: iconButtonPropsSchema,
  TextField: textFieldPropsSchema,
  Checkbox: checkboxPropsSchema,
  Switch: switchPropsSchema,
  ListTile: listTilePropsSchema,
  Slider: sliderPropsSchema,
  RadioGroup: radioGroupPropsSchema,
  Card: cardPropsSchema,
  Opacity: opacityPropsSchema,
  AspectRatio: aspectRatioPropsSchema,
  Wrap: wrapPropsSchema,
  AsyncBuilder: asyncBuilderPropsSchema,
  ListView: listViewPropsSchema,
  SingleChildScrollView: singleChildScrollViewPropsSchema,
  GridView: gridViewPropsSchema,
  PageView: pageViewPropsSchema,
  TabBar: tabBarPropsSchema,
  WebView: webViewPropsSchema,
  VideoPlayer: videoPlayerPropsSchema,
  Progress: progressPropsSchema,
  Badge: badgePropsSchema,
  Chip: chipPropsSchema,
  Tooltip: tooltipPropsSchema,
  ExpansionTile: expansionTilePropsSchema,
  SearchBar: searchBarPropsSchema,
  ComponentInstance: componentInstancePropsSchema,
  SlotContent: slotContentPropsSchema,
  CustomWidget: customWidgetPropsSchema,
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
export type ComponentInstanceProps = PropsMap["ComponentInstance"];

export const WIDGET_TYPES = Object.keys(propsSchemas) as WidgetType[];

export function isWidgetType(value: string): value is WidgetType {
  return Object.prototype.hasOwnProperty.call(propsSchemas, value);
}
