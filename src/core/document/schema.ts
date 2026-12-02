import { z } from "zod";
import { scaffoldSchema } from "./scaffold";
import { functionsSchema } from "./functions";
import { dependenciesSchema } from "./dependencies";
import { connectionsSchema } from "./connections";
import { customWidgetsSchema } from "./custom-widgets";
import { routingSchema } from "./routing";
import { stateSchema } from "./state";
import { CURRENT_SCHEMA_VERSION } from "./types";
import { propElseSchema, propRulesSchema, visibilitySchema } from "./conditional";
import { routeSchema, appThemeSchema, hexColorSchema, textStyleSchema } from "./values";

const id = z.string().min(1);

export const themeSchema = z.strictObject({
  app: appThemeSchema.optional(),
  colors: z.array(z.strictObject({ id, name: z.string().min(1), value: hexColorSchema, darkValue: hexColorSchema.optional() })),
  textStyles: z.array(
    z.strictObject({ id, name: z.string().min(1), style: textStyleSchema.omit({ tokenId: true }) }),
  ),
});

export const assetSchema = z.strictObject({
  id,
  name: z.string().min(1),
  mimeType: z.string().min(1),
  byteSize: z.number().int().min(0),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
});

export const exposedPropSchema = z.strictObject({
  key: z.string().min(1),
  label: z.string().min(1),
  target: z.strictObject({ nodeId: id, prop: z.string().min(1) }),
});

/**
 * Structural schema (layer 1). Node trees are `unknown` here: they are parsed by
 * `parseNode` in validate.ts because a recursive tree cannot be a single discriminated union.
 */
export const animationSchema = z.strictObject({
  preset: z.enum(["none", "fade", "slideUp", "scale"]),
  durationMs: z.number().int().min(0).max(10000),
});
export const pageTransitionSchema = z.enum(["default", "fade", "slide", "scale"]);

export const projectStructureSchema = z.strictObject({
  schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
  id,
  name: z.string().min(1),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  theme: themeSchema,
  state: stateSchema.optional(),
  functions: functionsSchema.optional(),
  dependencies: dependenciesSchema.optional(),
  connections: connectionsSchema.optional(),
  l10n: z.strictObject({ locales: z.array(z.string().min(2).max(12)).max(20), entries: z.array(z.strictObject({ key: z.string().min(1).max(80), values: z.record(z.string(), z.string()) })).max(500) }).optional(),
  mobile: z.strictObject({
    appId: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,4}$/).max(120).optional(),
    version: z.string().regex(/^\d+\.\d+\.\d+$/).max(20).optional(),
    minSdk: z.number().int().min(16).max(35).optional(),
    targetSdk: z.number().int().min(16).max(35).optional(),
    compileSdk: z.number().int().min(16).max(35).optional(),
    platforms: z.array(z.enum(["android", "ios", "web", "macos", "windows", "linux"])).max(6).optional(),
    permissions: z.array(z.enum(["internet","networkState","camera","photos","location","locationBackground","notification","microphone","contacts","storage","biometric","bluetooth","bluetoothScan","bluetoothConnect","wifi","nfc","vibrate","calendar","sms","phone","callLog","sensors","recordAudio","bodySensors","activityRecognition","nearbyDevices","usb","foregroundService"])).max(28).optional(),
    nativeFiles: z.array(z.strictObject({ path: z.string().min(1).max(200), content: z.string().max(200_000) })).max(20).optional(),
  }).optional(),
  codeOverrides: z.record(z.string().min(1).max(300), z.string().max(500_000)).optional(),
  customWidgets: customWidgetsSchema.optional(),
  routing: routingSchema.optional(),
  screens: z.array(
    z.strictObject({
      id,
      name: z.string().min(1),
      width: z.number().positive(),
      height: z.number().positive(),
      root: z.unknown(),
      scaffold: scaffoldSchema.optional(),
      route: routeSchema.optional(),
      pageTransition: pageTransitionSchema.optional(),
    }),
  ),
  assets: z.array(assetSchema),
  components: z.array(
    z.strictObject({
      id,
      name: z.string().min(1),
      root: z.unknown(),
      exposedProps: z.array(exposedPropSchema),
      slotNodeId: id.optional(),
      slots: z.array(z.strictObject({ key: z.string().min(1), nodeId: id })).optional(),
      variants: z.array(z.strictObject({ key: z.string().min(1), name: z.string().min(1), values: z.record(z.string(), z.unknown()) })).optional(),
    }),
  ),
});

export const nodeEditorSchema = z.strictObject({
  name: z.string().optional(),
  locked: z.boolean().optional(),
  hidden: z.boolean().optional(),
});

/** Base shape of a node of a *known* type. */
/** Responsive layouts: hidden breakpoints + per-breakpoint prop overrides. */
export const responsiveConfigSchema = z.strictObject({
  hiddenOn: z.array(z.enum(["mobile", "tablet", "desktop"])).optional(),
  tablet: z.record(z.string(), z.unknown()).optional(),
  desktop: z.record(z.string(), z.unknown()).optional(),
});

export const knownNodeBaseSchema = z.strictObject({
  id,
  type: z.string().min(1),
  props: z.unknown(),
  children: z.array(z.unknown()),
  editor: nodeEditorSchema.optional(),
  visibleWhen: visibilitySchema.optional(),
  propRules: propRulesSchema.optional(),
  propElse: propElseSchema.optional(),
  responsive: responsiveConfigSchema.optional(),
  animation: animationSchema.optional(),
});

/** Base shape of a node of an unknown type: extra keys are allowed and preserved in `raw`. */
export const unknownNodeBaseSchema = z.looseObject({
  id,
  type: z.string().min(1),
  children: z.array(z.unknown()),
  editor: nodeEditorSchema.optional(),
  visibleWhen: visibilitySchema.optional(),
  propRules: propRulesSchema.optional(),
  propElse: propElseSchema.optional(),
  responsive: responsiveConfigSchema.optional(),
  animation: animationSchema.optional(),
});
