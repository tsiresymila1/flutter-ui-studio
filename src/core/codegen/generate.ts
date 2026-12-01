import { z } from "zod";
import type { Diagnostic } from "@/core/diagnostics";
import {
  BOX_FITS,
  actionSchema,
  PLACEHOLDER_PATTERN,
  OUT_PLACEHOLDER_PATTERN,
  STATE_PLACEHOLDER_PATTERN,
  getVariable,
  actionVariableUses,
  nodeVariableUses,
  guardsOf,
  conditionVariableIds,
  flowIsAsync,
  flowStructure,
  walkSteps,
  flowToSteps,
  isLegacyFlow as isLegacy,
  FLOW_WHILE_MAX,
  FLOW_REPEAT_MAX,
  functionHomes,
  functionDartType,
  customPropInitial,
  baseParamValue,
  customSlotBlocks,
  builtinSlotBlock,
  customWidgetsOf,
  getCustomWidget,
  type CustomPropValue,
  type CustomWidgetDefinition,
  type CustomWidgetProp,
  dependenciesOf,
  connectionsOf,
  getEndpoint,
  getConnection,
  connectionSecrets,
  firebaseConnection,
  firebaseInUse,
  supabaseConnection,
  supabaseEnvField,
  secretHeaders,
  pathParams,
  type ConnectionDefinition,
  functionsOf,
  variableDartType,
  variablesOf,
  routeParams,
  type FunctionHome,
  type StateVariable,
  type DataSet,
  colorValueSchema,
  type Action,
  type Condition,
  type PartVisibility,
  type AnyFlow,
  type Operand,
  type SupabaseFilter,
  type SupabaseOrder,
  type PropRules,
  ruleContainerOf,
  setPathValue,
  withRuleContainer,
  type Step,
  dimensionSchema,
  edgeInsetsSchema,
  defaultSlotChildren,
  getVariant,
  namedSlotTarget,
  slotContents,
  resolveExposure,
  slotTakesList,
  slotTarget,
  canKeepSpace,
  validateInvariants,
  type ColorValue,
  type ComponentDefinition,
  type ExposableControlKind,
  type FlowAction,
  type ProjectDocument,
  type ScreenDocument,
  type TextStyleProps,
  type WidgetNode,
  type BoxDecoration,
} from "@/core/document";
import { APP_PATH, ROUTER_PATH, SHARED_ACTIONS_PATH, SHARED_STATE_PATH, THEME_PATH, TOKENS_PATH, componentPath, componentStatePath, customWidgetPath, featureActionsPath, featureNames, relativeImport, screenPath, stateFileOf } from "./layout";
import { hasPersistedState, RIVERPOD_IMPORT, declaredStateNames, generateStateFiles, providerName, providerRef, stateLiteral } from "./state";
import { call, ifItem, list, named, positional, printExpr, raw, ternary, type DartArg, type DartExpr } from "./dart-ast";
import { mergeVariants, type Variant } from "./rules";
import { RESPONSIVE_CONTENT, RESPONSIVE_PATH } from "./responsive";
import { ANIMATIONS_CONTENT, ANIMATIONS_PATH } from "./animations";
import {
  CLIP,
  CROSS_AXIS,
  KEYBOARD_TYPE_DART,
  MAIN_AXIS,
  MAIN_AXIS_SIZE,
  TEXT_ALIGN,
  TEXT_DECORATION,
  TEXT_FIELD_ALIGN,
  TEXT_OVERFLOW,
  WRAP_ALIGNMENT,
  WRAP_CROSS,
  dartAlignment,
  dartColorLiteral,
  dartDimension,
  dartEdgeInsets,
  dartEnum,
  dartIcon,
  dartNumber,
  dartRadius,
  dartString,
  toCamelCase,
  toPascalCase,
  toSnakeCase,
  uniqueName,
} from "./serializers";

export type GenerateOptions = {
  /** `parameter` uses Row/Column `spacing:` (Flutter >= 3.27). `sizedBox` emits SizedBox separators for older SDKs. */
  spacing?: "parameter" | "sizedBox";
  /** Also emit what a runnable project needs: `pubspec.yaml`, `lib/main.dart` and `lib/app.dart` (always). */
  project?: boolean;
  /** Preview only: asset id → base64 bytes. Images are then embedded (`Image.memory`) instead of read from `assets/`. */
  previewAssets?: Readonly<Record<string, string>>;
  /** Preview only: endpoint clients return their configured mock JSON instead of calling the network. */
  previewMocks?: boolean;
  /**
   * Local Run only (never for an export): `insets` are the status bar and home indicator the studio draws around the app
   * (the app sees them as `MediaQuery` padding, so `SafeArea` matches the canvas), and `startScreenId` is where the app opens
   * (the screen being edited), instead of the first one.
   */
  run?: { insets: { top: number; bottom: number }; startScreenId?: string; /** The theme brightness the canvas shows (overrides the theme mode, so Run matches what you see). */ brightness?: "light" | "dark" };
};

export type ExportFile = { path: string; content: string };
/** An imported asset the export references: the UI attaches the stored bytes at `path` (the generator never sees them). */
export type AssetExport = { assetId: string; path: string; mimeType: string };
export type GenerateResult = { files: ExportFile[]; assets: AssetExport[]; diagnostics: Diagnostic[] };

const MATERIAL_IMPORT = "package:flutter/material.dart";
const GO_ROUTER_IMPORT = "package:go_router/go_router.dart";
const GENERATOR = "Flutter UI Studio";

/** Dart parameter list of a generated action function. */
type ActionSignature = string;

type TokenNames = { colors: Map<string, string>; textStyles: Map<string, string> };

/** One constructor parameter of a generated component class. */
type ParamSpec = {
  key: string;
  /** Dart identifier. */
  name: string;
  kind: ExposableControlKind;
  integer: boolean;
  nodeId: string;
  path: string;
  /** Value stored in the definition; becomes the constructor default. */
  current: unknown;
  /** Actions only: parameter list of the callback (see `ACTION_SIGNATURE`). */
  signature?: ActionSignature;
};

type Ctx = {
  doc: ProjectDocument;
  options: Required<Omit<GenerateOptions, "run">> & Pick<GenerateOptions, "run">;
  tokens: TokenNames;
  diagnostics: Diagnostic[];
  /** Attribution for diagnostics emitted while generating the current file. */
  screenId: string;
  componentId: string | undefined;
  usesTokens: boolean;
  /** Generating a Dart constant (token file, parameter default): `Theme.of(context)` is not available. */
  constOnly: boolean;
  /** Sample-data constants (`const _rows1 = …`) emitted after the class of the file being generated. */
  dataDecls: string[];
  /** Inside a list/grid item template: where `{{field}}` placeholders read their values from. */
  rowScope: { rows: string; index: string; fields: ReadonlySet<string> } | null;
  /** Nesting depth of item templates (names the builder `index` variables). */
  rowDepth: number;
  /** Route parameters of the screen being generated (`/product/:id` → `id`): available as `{{id}}`. */
  screenParams: ReadonlySet<string>;
  /** The file uses `base64Decode` (embedded preview images). */
  usesConvert: boolean;
  /** Highest Flutter version a generated feature needs (3.32 for RadioGroup); raises the manifest and pubspec floors. */
  needsFlutter: number;
  /** While generating a component body: the node that receives the instance's `child`/`children`. */
  slots: Map<string, { param: string; list: boolean }>;
  usedComponents: Set<string>;
  /** While a flow is generated: its generator and the call results visible so far (for `{{out.name}}` / `{{event}}` in texts). */
  flowGen: FlowGen | null;
  flowScope: ReadonlyMap<string, string> | null;
  /** The file being generated navigates with go_router (imports it). */
  usesRouter: boolean;
  /** Extra import directives of the file being generated (`import 'package:http/http.dart' as http;`), from flow blocks. */
  flowImports: Set<string>;
  /** The screen being generated has a Validate form step: its body sits in a `Form(key: _formKey)` and the screen is stateful. */
  usesForm: boolean;
  /** Some bound text field uses `SyncedText`: the project gets `lib/shared/widgets/synced_text.dart`. */
  usesSyncedText: boolean;
  /** Some flow listens to a Supabase realtime stream: the project gets `lib/shared/supabase_streams.dart`. */
  usesSupabaseStreams: boolean;
  /** Some flow listens to a WebSocket/SSE endpoint: the project gets `lib/shared/streams.dart`. */
  usesStreams: boolean;
  /** `${owner}\0${variableId}` → the field whose change flow writes that variable (to warn when two fields share one). */
  eventWriters: Map<string, string>;
  /** Some file reads JSON paths: the project gets `lib/shared/utils/json_path.dart`. */
  usesJson: boolean;
  /** Some widget uses responsive layouts: the project gets `lib/shared/responsive.dart`. */
  usesResponsive: boolean;
  /** Some widget/screen uses animations: the project gets `lib/shared/animations.dart`. */
  usesAnimations: boolean;
  /** Packages flow blocks need (`http`, `shared_preferences`…): declared in the pubspec. */
  flowPackages: Set<string>;
  /** Screen id → go_router path. */
  routes: Map<string, string>;
  /** Some file uses go_router, so the project needs the package and a router. */
  routerUsed: boolean;
  /** Asset id → exported path (`assets/images/<name>.<ext>`), for every project asset. */
  assetPaths: Map<string, string>;
  /** Some widget uses `Image.asset`, so the manifest/README mention the assets folder. */
  assetsUsed: Set<string>;
  /** The file being generated calls functions: the actions files it imports. */
  actionFiles: Set<string>;
  /** The file reads or writes state: it imports Riverpod and its widget is a `ConsumerWidget` (`ref` is in scope). */
  usesState: boolean;
  /** Variable ids already watched in this file: their auto-disposed provider stays alive without a dummy listener. */
  watchedVariables: Set<string>;
  /** State files the file being generated imports. */
  stateFiles: Set<string>;
  /** Component id → its state file. */
  componentStates: Map<string, string>;
  /** The component being generated uses its own state: it becomes a `ConsumerStatefulWidget` (one `_scope` per instance). */
  usesComponentScope: boolean;
  /** Path of the file being generated (relative imports are computed from it). */
  currentPath: string;
  /** Screen id → feature directory; screen id → file path; component id → file path. */
  features: Map<string, string>;
  screenPaths: Map<string, string>;
  componentPaths: Map<string, string>;
  /** Where each called function is exported (feature of its only caller, or shared). */
  homes: Map<string, FunctionHome>;
  /** Every named function an action calls, with the Dart parameters (after `WidgetRef ref`) it must accept. Becomes the actions files. */
  actionStubs: Map<string, ActionSignature>;
  /** Dart return type of every called function (`void`, `bool`, `Future<void>`, `Future<String>`…). */
  actionReturns: Map<string, string>;
  /** Private flow methods (`_flow1`) of the file being generated, appended to its class. */
  flowMethods: string[];
  flowCount: number;
  /** Names of the flow methods already used in the file being generated. */
  flowNames: Set<string>;
  /** How state is read in the code being generated: widgets `watch` (rebuild); flow methods `read`. */
  readMode: "watch" | "read";
  classNames: Map<string, string>;
  params: Map<string, ParamSpec[]>;
  /** `${nodeId}\0${path}` → parameter name, only while generating a component body. */
  bindings: Map<string, string> | null;
};

const bindKey = (nodeId: string, path: string) => `${nodeId}\u0000${path}`;

/** Two fields whose change flows both `set` the same variable from the typed text: the usual result of copy-pasting a field. */
function warnSharedEventWriter(ctx: Ctx, nodeId: string, flow: Parameters<typeof flowStructure>[0]): void {
  const written = new Set<string>();
  walkSteps(flowStructure(flow).steps, (step) => {
    if (step.type === "update" && step.op === "set" && step.value?.type === "event") written.add(step.variableId);
  });
  for (const variableId of written) {
    const key = `${ctx.componentId ?? ctx.screenId}\u0000${variableId}`;
    const other = ctx.eventWriters.get(key);
    if (other === undefined) ctx.eventWriters.set(key, nodeId);
    else if (other !== nodeId) diagnose(ctx, "warning", "codegen/shared-field-variable", `Two fields write the typed text into "${getVariable(ctx.doc, variableId)?.name ?? "the same variable"}": the last one typed wins and the other variable stays empty. Point each field's change flow at its own variable, or bind it with Value.`, nodeId);
  }
}

function diagnose(ctx: Ctx, severity: Diagnostic["severity"], code: string, message: string, nodeId?: string): void {
  ctx.diagnostics.push({ severity, code, message, nodeId, screenId: ctx.componentId ?? ctx.screenId });
}

/**
 * A variable a node uses, if it is visible here (a screen-scope variable only inside its own screen; components see app scope only;
 * state cannot appear in a Dart constant). Marks the file as using state. Diagnoses and returns `null` otherwise.
 */
function claimVariable(ctx: Ctx, found: StateVariable | undefined, label: string, nodeId: string): StateVariable | null {
  const problem = !found
    ? "refers to a variable that does not exist"
    : found.scope.type === "screen" && (ctx.componentId !== undefined || ctx.screenId !== found.scope.screenId)
      ? `uses "${found.name}", which belongs to another screen`
      : found.scope.type === "component" && ctx.componentId !== found.scope.componentId
        ? `uses "${found.name}", which belongs to a component`
        : ctx.constOnly
        ? "cannot read state in a constant (a component parameter default)"
        : null;
  if (problem || !found) {
    diagnose(ctx, "error", "codegen/missing-variable", `${label} ${problem}; exported without it.`, nodeId);
    return null;
  }
  ctx.usesState = true;
  ctx.stateFiles.add(stateFileOf(found, ctx.features, ctx.componentStates));
  if (found.scope.type === "component") ctx.usesComponentScope = true;
  return found;
}
/** The actions file a function is exported to. */
function actionsPathOf(home: FunctionHome | undefined, ctx: Ctx): string {
  const feature = home?.type === "feature" ? ctx.features.get(home.screenId) : undefined;
  return feature ? featureActionsPath(feature) : SHARED_ACTIONS_PATH;
}
const readState = (v: StateVariable, mode: "watch" | "read", ctx?: Ctx): string => {
  if (mode === "watch") ctx?.watchedVariables.add(v.id);
  return `ref.${mode}(${providerRef(v)})`;
};
const writeState = (v: StateVariable, valueExpr: string): string => `ref.read(${providerRef(v)}.notifier).set(${valueExpr})`;

function buildTokenNames(doc: ProjectDocument): TokenNames {
  const colors = new Map<string, string>();
  const textStyles = new Map<string, string>();
  const takenC = new Set<string>();
  const takenT = new Set<string>();
  doc.theme.colors.forEach((t) => colors.set(t.id, uniqueName(toCamelCase(t.name, "color"), takenC)));
  doc.theme.textStyles.forEach((t) => textStyles.set(t.id, uniqueName(toCamelCase(t.name, "style"), takenT)));
  return { colors, textStyles };
}

function colorExpr(c: ColorValue, ctx: Ctx, nodeId: string): DartExpr {
  if ("hex" in c) return dartColorLiteral(c.hex);
  if ("role" in c) {
    if (ctx.constOnly) {
      diagnose(ctx, "error", "codegen/role-in-const", `Theme color role "${c.role}" cannot be used where Dart needs a constant (theme text styles, component parameter defaults).`, nodeId);
      return raw("Colors.transparent");
    }
    return raw(`Theme.of(context).colorScheme.${c.role}`);
  }
  const name = ctx.tokens.colors.get(c.tokenId);
  if (!name) {
    diagnose(ctx, "error", "codegen/missing-token", `Unknown color token "${c.tokenId}"`, nodeId);
    return raw("Colors.transparent");
  }
  ctx.usesTokens = true;
  // A token with a dark value follows the theme brightness, so it is read through the context (not a constant).
  if (ctx.doc.theme.colors.find((t) => t.id === c.tokenId)?.darkValue) {
    if (ctx.constOnly) {
      diagnose(ctx, "error", "codegen/themed-token-in-const", `Color token "${name}" has a dark value and cannot be used where Dart needs a constant (theme text styles, component parameter defaults).`, nodeId);
      return raw("Colors.transparent");
    }
    return raw(`AppColors.${name}(context)`);
  }
  return raw(`AppColors.${name}`);
}

/** The Dart expression a prop is bound to (a component parameter), if any. */
type Bind = (path: string, make?: () => DartExpr) => string | undefined;

function textStyleArgs(style: Omit<TextStyleProps, "tokenId">, ctx: Ctx, nodeId: string, bind?: Bind): DartArg[] {
  const args: DartArg[] = [];
  const b = (field: string, make: () => DartExpr): DartExpr => {
    const name = bind?.(`style.${field}`, make);
    return name ? raw(name) : make();
  };
  if (style.fontSize !== undefined) args.push(named("fontSize", b("fontSize", () => dartNumber(style.fontSize as number))));
  if (style.fontWeight !== undefined) args.push(named("fontWeight", raw(`FontWeight.w${style.fontWeight}`)));
  if (style.fontStyle !== undefined) args.push(named("fontStyle", raw(`FontStyle.${style.fontStyle}`)));
  if (style.fontFamily !== undefined) args.push(named("fontFamily", dartString(style.fontFamily)));
  if (style.color) args.push(named("color", b("color", () => colorExpr(style.color as ColorValue, ctx, nodeId))));
  if (style.decoration !== undefined) args.push(named("decoration", dartEnum("TextDecoration", style.decoration, TEXT_DECORATION)));
  if (style.height !== undefined) args.push(named("height", b("height", () => dartNumber(style.height as number))));
  if (style.letterSpacing !== undefined) args.push(named("letterSpacing", b("letterSpacing", () => dartNumber(style.letterSpacing as number))));
  if (style.wordSpacing !== undefined) args.push(named("wordSpacing", b("wordSpacing", () => dartNumber(style.wordSpacing as number))));
  return args;
}

function textStyleExpr(style: TextStyleProps | undefined, ctx: Ctx, nodeId: string, bind?: Bind): DartExpr | null {
  if (!style) return null;
  const { tokenId, ...own } = style;
  const args = textStyleArgs(own, ctx, nodeId, bind);
  if (tokenId) {
    const name = ctx.tokens.textStyles.get(tokenId);
    if (!name) {
      diagnose(ctx, "error", "codegen/missing-token", `Unknown text style token "${tokenId}"`, nodeId);
      return args.length ? call("TextStyle", args) : null;
    }
    ctx.usesTokens = true;
    return args.length ? call(`AppTextStyles.${name}.copyWith`, args) : raw(`AppTextStyles.${name}`);
  }
  return args.length ? call("TextStyle", args) : null;
}

function childArg(node: WidgetNode, ctx: Ctx): DartArg[] {
  const own = node.children[0] ? genNode(node.children[0], ctx) : null;
  // A content slot: the instance's widget replaces the default content, if there is one.
  const slot = ctx.slots.get(node.id);
  if (slot) return [named("child", own ? raw(`${slot.param} ?? ${own.kind === "ternary" ? `(${printExpr(own, 0, 0)})` : printExpr(own, 0, 0)}`) : raw(slot.param))];
  return own ? [named("child", own)] : [];
}

/** Interleaves `gap` between items (used where Flutter has no `spacing:` parameter). */
function spaced(items: DartExpr[], gap: DartExpr | null): DartExpr[] {
  if (!gap) return items;
  const out: DartExpr[] = [];
  items.forEach((item, i) => {
    // A removable item brings its own gap, so the gap goes away with it.
    if (i > 0 && item.kind === "if") out.push(ifItem(item.test, raw(`...[${printExpr(gap, 0, 0)}, ${printExpr(item.then, 0, 0)}]`)));
    else {
      if (i > 0) out.push(gap);
      out.push(item);
    }
  });
  return out;
}

function childrenArg(node: WidgetNode, ctx: Ctx, gap: DartExpr | null = null): DartArg[] {
  const slot = ctx.slots.get(node.id);
  if (slot) {
    // A content slot: the instance's widgets follow the component's own children.
    if (node.children.length === 0) return [named("children", raw(slot.param))];
    return [named("children", list([...spaced(node.children.map((c) => genItem(c, ctx)), gap), raw(`...${slot.param}`)]))];
  }
  if (node.children.length === 0) return [];
  return [named("children", list(spaced(node.children.map((c) => genItem(c, ctx)), gap)))];
}

function genDecoration(deco: BoxDecoration, ctx: Ctx, node: WidgetNode, bind: Bind): DartExpr | null {
  const d: DartArg[] = [];
  if (deco.color) {
    const make = () => colorExpr(deco.color as ColorValue, ctx, node.id);
    const bound = bind("decoration.color", make);
    d.push(named("color", bound ? raw(bound) : make()));
  }
  if (deco.gradient) {
    d.push(
      named(
        "gradient",
        deco.gradient.kind === "radial"
          ? call("RadialGradient", [
              named("center", dartAlignment(deco.gradient.begin)),
              ...(deco.gradient.radius !== undefined ? [named("radius", dartNumber(deco.gradient.radius))] : []),
              named("colors", list([colorExpr(deco.gradient.from, ctx, node.id), colorExpr(deco.gradient.to, ctx, node.id)])),
            ])
          : deco.gradient.kind === "sweep"
            ? call("SweepGradient", [
                named("center", dartAlignment(deco.gradient.begin)),
                named("colors", list([colorExpr(deco.gradient.from, ctx, node.id), colorExpr(deco.gradient.to, ctx, node.id)])),
              ])
            : call("LinearGradient", [
                named("begin", dartAlignment(deco.gradient.begin)),
                named("end", dartAlignment(deco.gradient.end)),
                named("colors", list([colorExpr(deco.gradient.from, ctx, node.id), colorExpr(deco.gradient.to, ctx, node.id)])),
              ]),
      ),
    );
  }
  if (deco.border) {
    d.push(named("border", call("Border.all", [named("color", colorExpr(deco.border.color, ctx, node.id)), named("width", dartNumber(deco.border.width))])));
  }
  if (deco.borderSides) {
    const side = (s: NonNullable<typeof deco.borderSides.top>) => call("BorderSide", [named("color", colorExpr(s.color, ctx, node.id)), named("width", dartNumber(s.width))]);
    const sides = (["top", "right", "bottom", "left"] as const).flatMap((k) => {
      const s = deco.borderSides?.[k];
      return s ? [named(k, side(s))] : [];
    });
    if (sides.length) d.push(named("border", call("Border", sides)));
  }
  if (deco.borderRadius !== undefined) d.push(named("borderRadius", dartRadius(deco.borderRadius)));
  if (deco.shape === "circle") d.push(named("shape", raw("BoxShape.circle")));
  if (deco.boxShadow?.length) {
    d.push(
      named(
        "boxShadow",
        list(
          deco.boxShadow.map((s) =>
            call("BoxShadow", [
              named("color", colorExpr(s.color, ctx, node.id)),
              named("offset", call("Offset", [positional(dartNumber(s.offsetX)), positional(dartNumber(s.offsetY))])),
              named("blurRadius", dartNumber(s.blurRadius)),
              named("spreadRadius", dartNumber(s.spreadRadius)),
            ]),
          ),
        ),
      ),
    );
  }
  return d.length ? call("BoxDecoration", d) : null;
}

const BUTTON_CLASS = { elevated: "ElevatedButton", filled: "FilledButton", outlined: "OutlinedButton", text: "TextButton" } as const;
const ICON_BUTTON_CTOR = { standard: "IconButton", filled: "IconButton.filled", filledTonal: "IconButton.filledTonal", outlined: "IconButton.outlined" } as const;

/** An action as Dart: `call` is the invocation (`context.push('/a')`, `onLogin()`); `tearOff` is set for named functions (`onLogin`). */
type ResolvedAction = { call: string; tearOff?: string };

/**
 * Resolves an action. Navigation uses go_router through the `context` of the enclosing `build`; named functions are
 * stubs generated into `lib/actions/app_actions.dart`. `null` when the target cannot be resolved (already diagnosed).
 */
function resolveAction(action: Action, signature: ActionSignature, ctx: Ctx, nodeId: string): ResolvedAction | null {
  switch (action.type) {
    case "back":
      ctx.usesRouter = true;
      ctx.routerUsed = true;
      return { call: "context.pop()" };
    case "navigate": {
      const path = ctx.routes.get(action.screenId);
      if (!path) {
        diagnose(ctx, "error", "codegen/missing-screen", `Action navigates to unknown screen "${action.screenId}"; exported without an action.`, nodeId);
        return null;
      }
      ctx.usesRouter = true;
      ctx.routerUsed = true;
      // `:param` segments take their values from the action; `{{field}}` placeholders work inside list items.
      const given = action.params ?? {};
      const segments = path.split("/").map((segment) => {
        if (!segment.startsWith(":")) return segment;
        const name = segment.slice(1);
        if (!(name in given) || given[name] === "") {
          diagnose(ctx, "error", "codegen/missing-route-param", `Navigation to "${path}" needs a value for :${name}; exported with an empty one.`, nodeId);
          return "";
        }
        // Literal parts of the value are encoded now; `{{field}}` parts are encoded where they are read.
        return given[name].split(/(\{\{[^}]*\}\})/).map((part, i) => (i % 2 === 1 ? part : encodeURIComponent(part))).join("");
      });
      const target = itemString(segments.join("/"), ctx, nodeId, true);
      return { call: `context.${action.mode === "replace" ? "pushReplacement" : "push"}(${printExpr(target, 0, 0)})` };
    }
    case "set": {
      const variable = claimVariable(ctx, getVariable(ctx.doc, action.variableId), "A set action", nodeId);
      return variable ? { call: writeState(variable, stateLiteral(variable.type, action.value)) } : null;
    }
    case "call": {
      const args = action.args ?? [];
      // A variable argument is read when the action runs and typed by the variable (`String arg1`).
      const vars = args.map((a) => (a.type === "variable" ? claimVariable(ctx, getVariable(ctx.doc, a.variableId), "A call argument", nodeId) : null));
      const extra = args.map((a, i) => {
        if (a.type === "variable") return `${variableDartType(vars[i]?.type ?? "string")} arg${i + 1}`;
        if (a.type === "null") return `Object? arg${i + 1}`;
        return `${a.type === "string" ? "String" : a.type === "boolean" ? "bool" : Number.isInteger(a.value) ? "int" : "double"} arg${i + 1}`;
      });
      const literals = args.map((a, i) => {
        if (a.type === "variable") return vars[i] ? readState(vars[i], "read") : "''";
        if (a.type === "null") return "null";
        return a.type === "string" ? printExpr(dartString(a.value), 0, 0) : String(a.value);
      });
      const declared = declaredCall(
        ctx,
        action.name,
        args.map((a, i) => ({ dart: extra[i].split(" ")[0], expr: literals[i] })),
        nodeId,
      );
      registerFunction(ctx, action.name, [signature, ...(declared ? [declared.params] : extra)].filter(Boolean).join(", "), declared?.returns ?? "void", nodeId);
      return { call: `${action.name}(${["ref", ...(signature === "" ? [] : ["value"]), ...(declared ? declared.exprs : literals)].join(", ")})` };
    }
    case "flow":
      return genFlow(action, signature, ctx, nodeId);
  }
}

/**
 * The declared signature of function `name` (when the project declares one), matched to the arguments a call passes:
 * parameter text, argument expressions in order (an int widens to double) and the Dart return type. `null` = inferred.
 */
function declaredCall(ctx: Ctx, name: string, args: { dart: string; expr: string }[], nodeId: string): { params: string; exprs: string[]; returns?: string } | null {
  const def = functionsOf(ctx.doc).find((f) => f.name === name);
  if (!def?.params) return null;
  if (def.params.length !== args.length) {
    diagnose(ctx, "error", "codegen/call-arguments", `Function "${name}" takes ${def.params.length} argument${def.params.length === 1 ? "" : "s"}, but this call passes ${args.length}.`, nodeId);
  }
  const exprs = def.params.map((p, i) => {
    const want = functionDartType(p.type, p.nullable);
    const given = args[i];
    if (!given) return p.nullable ? "null" : want === "String" ? "''" : want === "bool" ? "false" : want === "double" ? "0.0" : "0";
    if (given.dart === "null" || given.dart === "Object?") {
      if (!p.nullable) diagnose(ctx, "error", "codegen/call-arguments", `Argument ${i + 1} of "${name}" (${p.name}) is ${want} and cannot be null.`, nodeId);
      return "null";
    }
    if (given.dart === want) return given.expr;
    if (want === "double" && given.dart === "int") return `${given.expr}.toDouble()`;
    diagnose(ctx, "error", "codegen/call-arguments", `Argument ${i + 1} of "${name}" (${p.name}) is ${want}, but this call passes ${given.dart}.`, nodeId);
    return given.expr;
  });
  return { params: def.params.map((p) => `${functionDartType(p.type, p.nullable)} ${p.name}`).join(", "), exprs, ...(def.returns ? { returns: functionDartType(def.returns, def.returnsNullable) } : {}) };
}

/**
 * Records a called function (its parameters after `WidgetRef ref`, and its Dart return type) so the actions file can declare it,
 * and makes the current file import that file. Two uses with different signatures or returns are an error.
 */
function registerFunction(ctx: Ctx, name: string, params: string, returns: string, nodeId: string): void {
  const knownParams = ctx.actionStubs.get(name);
  const knownReturn = ctx.actionReturns.get(name);
  if (knownParams !== undefined && (knownParams !== params || knownReturn !== returns)) {
    diagnose(
      ctx,
      "error",
      "codegen/action-signature",
      `Function "${name}" is used with different signatures ("${knownReturn} ${knownParams || "no parameters"}" and "${returns} ${params || "no parameters"}"); give each use its own function name.`,
      nodeId,
    );
  } else {
    ctx.actionStubs.set(name, params);
    ctx.actionReturns.set(name, returns);
  }
  // The function takes `ref` first, so the call site needs it: the widget becomes a `ConsumerWidget`.
  ctx.usesState = true;
  ctx.actionFiles.add(actionsPathOf(ctx.homes.get(name), ctx));
}

/* ------------------------------------------------------------------ flows */

const COMPARE_DART = { eq: "==", ne: "!=", lt: "<", le: "<=", gt: ">", ge: ">=" } as const;
const DART_DEFAULT = { String: "''", int: "0", double: "0.0", bool: "false" } as const;
type FlowType = "string" | "int" | "double" | "bool";
const flowDartType = (t: FlowType): "String" | "int" | "double" | "bool" => variableDartType(t) as "String" | "int" | "double" | "bool";

type FlowGen = { ctx: Ctx; nodeId: string; signature: ActionSignature; used: Set<string>; loopDepth: number; seq: number };

/** Packages the flow blocks use and the import of each. */
const FLOW_PACKAGES = {
  http: { package: "http", import: "import 'package:http/http.dart' as http;" },
  storage: { package: "shared_preferences", import: "import 'package:shared_preferences/shared_preferences.dart';" },
  secure: { package: "flutter_secure_storage", import: "import 'package:flutter_secure_storage/flutter_secure_storage.dart';" },
  url: { package: "url_launcher", import: "import 'package:url_launcher/url_launcher.dart';" },
  supabase: { package: "supabase_flutter", import: "import 'package:supabase_flutter/supabase_flutter.dart';" },
  firebaseCore: { package: "firebase_core", import: "import 'package:firebase_core/firebase_core.dart';" },
  firebaseAuth: { package: "firebase_auth", import: "import 'package:firebase_auth/firebase_auth.dart';" },
  cloudFirestore: { package: "cloud_firestore", import: "import 'package:cloud_firestore/cloud_firestore.dart';" },
  notification: { package: "flutter_local_notifications", import: "" },
  permission: { package: "permission_handler", import: "import 'package:permission_handler/permission_handler.dart';" },
  imagePicker: { package: "image_picker", import: "import 'package:image_picker/image_picker.dart';" },
  fcm: { package: "firebase_messaging", import: "import 'package:firebase_messaging/firebase_messaging.dart';" },
  fileStorage: { package: "path_provider", import: "import 'package:path_provider/path_provider.dart';" },
  analytics: { package: "firebase_analytics", import: "import 'package:firebase_analytics/firebase_analytics.dart';" },
  adMob: { package: "google_mobile_ads", import: "import 'package:google_mobile_ads/google_mobile_ads.dart';" },
  iap: { package: "in_app_purchase", import: "import 'package:in_app_purchase/in_app_purchase.dart';" },
  share: { package: "share_plus", import: "import 'package:share_plus/share_plus.dart';" },
} as const;
const SERVICES_IMPORT = "import 'package:flutter/services.dart';";
const SYNCED_TEXT_PATH = "lib/shared/widgets/synced_text.dart";
const DEVICE_NOTIFICATIONS_PATH = "lib/shared/notifications.dart";
/** Marks the current file as using responsive layouts (imports `lib/shared/responsive.dart`). */
const claimResponsive = (ctx: Ctx): void => {
  ctx.usesResponsive = true;
  ctx.flowImports.add(`import '${relativeImport(ctx.currentPath, RESPONSIVE_PATH)}';`);
};
/** Marks the current file as using animations (imports `lib/shared/animations.dart`). */
const claimAnimations = (ctx: Ctx): void => {
  ctx.usesAnimations = true;
  ctx.flowImports.add(`import '${relativeImport(ctx.currentPath, ANIMATIONS_PATH)}';`);
};
const breakpointTest = (bp: "tablet" | "desktop"): string => `studioBreakpointOf(context) == StudioBreakpoint.${bp === "tablet" ? "tablet" : "desktop"}`;
function requireSyncedText(ctx: Ctx): void {
  ctx.usesSyncedText = true;
  ctx.flowImports.add(`import '${relativeImport(ctx.currentPath, SYNCED_TEXT_PATH)}';`);
}

/** The `validator:` closure for a field's rules (required, minimum length, email), first failing rule wins. */
function validatorExpr(r: { required?: boolean; minLength?: number; email?: boolean; message?: string }): string {
  const msg = (fallback: string) => printExpr(dartString(r.message ?? fallback), 0, 0);
  const lines = ["(value) {", "  final text = (value ?? '').trim();"];
  if (r.required) lines.push(`  if (text.isEmpty) return ${msg("This field is required")};`);
  if (r.minLength) lines.push(`  if (text.isNotEmpty && text.length < ${r.minLength}) return ${msg(`At least ${r.minLength} characters`)};`);
  if (r.email) lines.push(`  if (text.isNotEmpty && !RegExp(r'^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$').hasMatch(text)) return ${msg("Enter a valid email address")};`);
  lines.push("  return null;", "}");
  return lines.join("\n");
}

const SUPABASE_STREAMS_PATH = "lib/shared/supabase_streams.dart";
function requireSupabaseStreams(ctx: Ctx): void {
  ctx.usesSupabaseStreams = true;
  ctx.flowImports.add(`import '${relativeImport(ctx.currentPath, SUPABASE_STREAMS_PATH)}';`);
}

const CACHE_PATH = "lib/shared/offline_cache.dart";
function requireOfflineCache(ctx: Ctx): void {
  ctx.flowImports.add(`import '${relativeImport(ctx.currentPath, CACHE_PATH)}';`);
}

function offlineCacheFile(): ExportFile {
  return {
    path: CACHE_PATH,
    content: [
      "import 'package:shared_preferences/shared_preferences.dart';",
      "",
      "/// Tiny local cache for values fetched from the network (used by cache flow blocks).",
      "class OfflineCache {",
      "  const OfflineCache._();",
      "  static const String _prefix = 'studio.cache.';",
      "  static Future<void> write(String key, String value) async {",
      "    final prefs = await SharedPreferences.getInstance();",
      "    await prefs.setString('$_prefix$key', value);",
      "  }",
      "  static Future<String?> read(String key) async {",
      "    final prefs = await SharedPreferences.getInstance();",
      "    return prefs.getString('$_prefix$key');",
      "  }",
      "}",
      "",
    ].join("\n"),
  };
}

const STREAMS_PATH = "lib/shared/streams.dart";
function requireStreams(ctx: Ctx): void {
  ctx.usesStreams = true;
  ctx.flowImports.add(`import '${relativeImport(ctx.currentPath, STREAMS_PATH)}';`);
}

function streamsFile(): ExportFile {
  return {
    path: STREAMS_PATH,
    content: [
      "import 'dart:async';",
      "",
      "final Map<String, StreamSubscription<dynamic>> _subscriptions = {};",
      "",
      "/// Listens to [stream] under [key]; a previous listener with the same key is cancelled first.",
      "void listenStream<T>(String key, Stream<T> stream, void Function(T data) onData) {",
      "  _subscriptions.remove(key)?.cancel();",
      "  _subscriptions[key] = stream.listen(onData);",
      "}",
      "",
      "/// Stops the listener registered under [key].",
      "void stopStream(String key) {",
      "  _subscriptions.remove(key)?.cancel();",
      "}",
      "",
    ].join("\n"),
  };
}

/** Keeps one subscription per name: listening again under a name replaces the previous one, and `stopSupabaseStream` cancels it. */
function supabaseStreamsFile(): ExportFile {
  return {
    path: SUPABASE_STREAMS_PATH,
    content: [
      "import 'dart:async';",
      "",
      "final Map<String, StreamSubscription<dynamic>> _subscriptions = {};",
      "",
      "/// Listens to [stream] under [key]; a previous listener with the same key is cancelled first.",
      "void listenSupabaseStream<T>(String key, Stream<T> stream, void Function(T data) onData) {",
      "  _subscriptions.remove(key)?.cancel();",
      "  _subscriptions[key] = stream.listen(onData);",
      "}",
      "",
      "/// Stops the listener registered under [key] (nothing happens when there is none).",
      "void stopSupabaseStream(String key) {",
      "  _subscriptions.remove(key)?.cancel();",
      "}",
      "",
    ].join("\n"),
  };
}

function syncedTextFile(): ExportFile {
  return {
    path: SYNCED_TEXT_PATH,
    content: [
      "import 'package:flutter/widgets.dart';",
      "",
      "/// Keeps a text field's controller in step with a state variable: typing updates the variable, and when the variable is",
      "/// changed from elsewhere (a flow that sets or clears it) the field shows the new text.",
      "class SyncedText extends StatefulWidget {",
      "  const SyncedText({super.key, required this.value, required this.builder});",
      "",
      "  final String value;",
      "  final Widget Function(TextEditingController controller) builder;",
      "",
      "  @override",
      "  State<SyncedText> createState() => _SyncedTextState();",
      "}",
      "",
      "class _SyncedTextState extends State<SyncedText> {",
      "  late final TextEditingController _controller = TextEditingController(text: widget.value);",
      "",
      "  @override",
      "  void didUpdateWidget(SyncedText oldWidget) {",
      "    super.didUpdateWidget(oldWidget);",
      "    if (_controller.text != widget.value) {",
      "      // Changing the controller during a build would rebuild its listeners (a surrounding Form) mid-build.",
      "      WidgetsBinding.instance.addPostFrameCallback((_) {",
      "        if (!mounted || _controller.text == widget.value) return;",
      "        _controller.value = TextEditingValue(",
      "          text: widget.value,",
      "          selection: TextSelection.collapsed(offset: widget.value.length),",
      "        );",
      "      });",
      "    }",
      "  }",
      "",
      "  @override",
      "  void dispose() {",
      "    _controller.dispose();",
      "    super.dispose();",
      "  }",
      "",
      "  @override",
      "  Widget build(BuildContext context) => widget.builder(_controller);",
      "}",
      "",
    ].join("\n"),
  };
}

const DART_CONVERT_IMPORT = "import 'dart:convert';";
const JSON_UTIL_PATH = "lib/shared/utils/json_path.dart";
/** The file being generated reads JSON paths: import the helpers, and the project gets them. */
function requireJsonUtil(ctx: Ctx): void {
  ctx.usesJson = true;
  ctx.flowImports.add(`import '${relativeImport(ctx.currentPath, JSON_UTIL_PATH)}';`);
}

const API_PATH = "lib/api.dart";
const ENV_PATH = "lib/env.dart";
const DART_INPUT_TYPE = { string: "String", number: "num", bool: "bool" } as const;
const connectionClass = (c: ConnectionDefinition): string => `${toPascalCase(c.name, "Api")}Client`;

/** `lib/api.dart` (one client class per connection, one static method per endpoint) and `lib/env.dart` (secret header values, read from `--dart-define`). */
function generateApiFiles(doc: ProjectDocument, options: GenerateOptions): ExportFile[] {
  const secrets = secretHeaders(doc);
  const rest = connectionsOf(doc).filter((c) => c.kind !== "supabase" && c.kind !== "firebase");
  const needsSocket = rest.some((c) => c.kind === "websocket");
  const needsConvert = rest.some((c) => c.kind === "graphql" || c.kind === "sse" || c.endpoints.some((e) => {
    if (e.method === "GET" || e.method === "DELETE") return false;
    const inPath = new Set(pathParams(e.path));
    return e.inputs.some((i) => !inPath.has(i.name));
  }));
  const lines = [...(needsConvert ? ["import 'dart:convert';", ""] : []), "import 'package:http/http.dart' as http;", ...(needsSocket ? ["import 'package:web_socket_channel/web_socket_channel.dart';", ""] : []), ...(secrets.length > 0 ? ["", "import 'env.dart';"] : []), ""];
  for (const c of rest) {
    lines.push(`/// REST connection "${c.name}": ${c.baseUrl.replace(/[\r\n]/g, " ")}`, `class ${connectionClass(c)} {`, `  const ${connectionClass(c)}._();`, "", `  static const String _baseUrl = ${printExpr(dartString(c.baseUrl), 0, 0)};`);
    const headers = c.headers.map((h) => `${printExpr(dartString(h.name), 0, 0)}: ${h.secret ? `Env.${secrets.find((s) => s.connection === c.name && s.header === h.name)?.field ?? "unknown"}` : printExpr(dartString(h.value ?? ""), 0, 0)}`);
    lines.push(`  static Map<String, String> get _headers => ${headers.length > 0 ? `{${headers.join(", ")}}` : "<String, String>{}"};`);
    for (const e of c.endpoints) {
      if (options.previewMocks && e.mockBody !== undefined) {
        lines.push("", `  static Future<http.Response> ${e.name}(${e.inputs.length > 0 ? `{${e.inputs.map((i) => `required ${DART_INPUT_TYPE[i.type]} ${i.name}`).join(", ")}}` : ""}) async {`, `    return http.Response(${printExpr(dartString(e.mockBody), 0, 0)}, 200);`, "  }");
        continue;
      }
      if (c.kind === "websocket" || c.kind === "sse") {
        const params = e.inputs.length > 0 ? `{${e.inputs.map((i) => `required ${DART_INPUT_TYPE[i.type]} ${i.name}`).join(", ")}}` : "";
        const uri = `Uri.parse('$_baseUrl${e.path.replace(/\{([^{}]*)\}/g, (_m, name: string) => `\${Uri.encodeComponent(${name}.toString())}`)}')`;
        if (c.kind === "websocket") {
          lines.push("", `  static Stream<String> ${e.name}(${params}) => WebSocketChannel.connect(${uri}).stream.map((event) => event.toString());`);
        } else {
          lines.push("", `  static Stream<String> ${e.name}(${params}) async* {`, `    final request = http.Request('GET', ${uri});`, "    final client = http.Client();", "    final response = await client.send(request);", "    await for (final line in response.stream.transform(utf8.decoder).transform(const LineSplitter())) {", "      if (line.startsWith('data:')) yield line.substring(5).trim();", "    }", "  }");
        }
        continue;
      }
      if (c.kind === "graphql") {
        const params = e.inputs.length > 0 ? `{${e.inputs.map((i) => `required ${DART_INPUT_TYPE[i.type]} ${i.name}`).join(", ")}}` : "";
        const variables = e.inputs.length > 0 ? `, 'variables': {${e.inputs.map((i) => `${printExpr(dartString(i.name), 0, 0)}: ${i.name}`).join(", ")}}` : "";
        lines.push("", `  static Future<http.Response> ${e.name}(${params}) {`, `    return http.post(Uri.parse('$_baseUrl'),`, "      headers: {..._headers, 'Content-Type': 'application/json'},", `      body: jsonEncode({'query': ${printExpr(dartString(e.query ?? ""), 0, 0)}${variables}}),`, "    ).timeout(const Duration(seconds: 30));", "  }");
        continue;
      }
      const hasBody = e.method !== "GET" && e.method !== "DELETE";
      const inPath = new Set(pathParams(e.path));
      const rest = e.inputs.filter((i) => !inPath.has(i.name));
      const path = e.path.replace(/\{([^{}]*)\}/g, (_m, name: string) => `\${Uri.encodeComponent(${name}.toString())}`);
      const map = (items: typeof rest, text: boolean) => `{${items.map((i) => `${printExpr(dartString(i.name), 0, 0)}: ${text && i.type !== "string" ? `${i.name}.toString()` : i.name}`).join(", ")}}`;
      const uri = `Uri.parse('$_baseUrl${path}')${!hasBody && rest.length > 0 ? `.replace(queryParameters: ${map(rest, true)})` : ""}`;
      const params = e.inputs.length > 0 ? `{${e.inputs.map((i) => `required ${DART_INPUT_TYPE[i.type]} ${i.name}`).join(", ")}}` : "";
      const sendsBody = hasBody && rest.length > 0;
      const headerArg = sendsBody ? "{..._headers, 'Content-Type': 'application/json'}" : "_headers";
      if (options.previewMocks && e.mockBody !== undefined) {
        lines.push("", `  static Future<http.Response> ${e.name}(${params}) async {`, `    return http.Response(${printExpr(dartString(e.mockBody), 0, 0)}, 200);`, "  }");
      } else {
        lines.push("", `  static Future<http.Response> ${e.name}(${params}) {`, `    return http.${e.method.toLowerCase()}(`, `      ${uri},`, `      headers: ${headerArg},`, ...(sendsBody ? [`      body: jsonEncode(${map(rest, false)}),`] : []), "    ).timeout(const Duration(seconds: 30));", "  }");
      }
    }
    lines.push("}", "");
  }
  const files: ExportFile[] = rest.length > 0 ? [{ path: API_PATH, content: `${lines.join("\n")}` }] : [];
  const all = connectionSecrets(doc);
  if (all.length > 0) {
    files.push({
      path: ENV_PATH,
      content: [
        "/// Secret values of the connections. None is stored in the project: pass them when you run or build the app, e.g.",
        ...all.map((s) => `///   --dart-define=${s.key}=...`),
        "class Env {",
        "  const Env._();",
        ...all.map((s) => `  static const String ${s.field} = String.fromEnvironment('${s.key}');`),
        "}",
        "",
      ].join("\n"),
    });
  }
  return files;
}

/** `lib/shared/utils/json_path.dart`: reading values out of decoded JSON by path (`data.items[0].name`). */
function jsonUtilFile(): ExportFile {
  return {
    path: JSON_UTIL_PATH,
    content: [
      "import 'dart:convert';",
      "",
      "final RegExp _segment = RegExp(r'([A-Za-z_][A-Za-z0-9_]*)|\\[(\\d+)\\]');",
      "",
      "/// Decodes a response body without throwing: a non-JSON body gives null and the bindings keep their defaults.",
      "Object? decodeJsonSafe(String text) {",
      "  try {",
      "    return jsonDecode(text) as Object?;",
      "  } catch (_) {",
      "    return null;",
      "  }",
      "}",
      "",
      "/// The value at `path` (`data.items[0].name`) inside decoded JSON, or null when the path leads nowhere.",
      "Object? jsonAt(Object? json, String path) {",
      "  Object? current = json;",
      "  for (final match in _segment.allMatches(path)) {",
      "    if (current == null) return null;",
      "    final key = match.group(1);",
      "    if (key != null) {",
      "      current = current is Map ? current[key] : null;",
      "    } else {",
      "      final index = int.parse(match.group(2)!);",
      "      current = current is List && index < current.length ? current[index] : null;",
      "    }",
      "  }",
      "  return current;",
      "}",
      "",
      "String? jsonStringAt(Object? json, String path) {",
      "  final value = jsonAt(json, path);",
      "  if (value == null) return null;",
      "  return value is Map || value is List ? jsonEncode(value) : value.toString();",
      "}",
      "",
      "int? jsonIntAt(Object? json, String path) {",
      "  final value = jsonAt(json, path);",
      "  return value is num ? value.toInt() : value is String ? int.tryParse(value) : null;",
      "}",
      "",
      "double? jsonDoubleAt(Object? json, String path) {",
      "  final value = jsonAt(json, path);",
      "  return value is num ? value.toDouble() : value is String ? double.tryParse(value) : null;",
      "}",
      "",
      "bool? jsonBoolAt(Object? json, String path) {",
      "  final value = jsonAt(json, path);",
      "  if (value is bool) return value;",
      "  if (value is String) return value == 'true' ? true : value == 'false' ? false : null;",
      "  return null;",
      "}",
      "",
      "/// One `{field: text}` row per item of the list at `path`; `keys` maps each field to its path inside an item.",
      "List<Map<String, String>> jsonRows(Object? json, String path, Map<String, String> keys) {",
      "  final list = jsonAt(json, path);",
      "  if (list is! List) return const [];",
      "  return [",
      "    for (final item in list) {for (final entry in keys.entries) entry.key: jsonStringAt(item, entry.value) ?? ''},",
      "  ];",
      "}",
      "",
    ].join("\n"),
  };
}
function requirePackage(g: FlowGen, key: keyof typeof FLOW_PACKAGES): void {
  g.ctx.flowPackages.add(FLOW_PACKAGES[key].package);
  g.ctx.flowImports.add(FLOW_PACKAGES[key].import);
}
/** A Dart `String` expression for an operand of any type. */
/** `.eq('done', true)`-style filter calls of a Supabase query, in order. */
const POSTGREST_FILTER = { eq: "eq", neq: "neq", gt: "gt", gte: "gte", lt: "lt", lte: "lte", like: "like", ilike: "ilike" } as const;
function supabaseFilterCalls(g: FlowGen, filters: readonly SupabaseFilter[], scope: ReadonlyMap<string, FlowType>, stream: boolean): string {
  return filters
    .map((f) => {
      const op = f.op ?? "eq";
      const column = printExpr(dartString(f.column), 0, 0);
      const value = flowOperand(g, f.value, scope);
      if (op === "is") return `.isFilter(${column}, ${f.value.type === "value" && f.value.value === "null" ? "null" : f.value.type === "value" ? String(f.value.value) : "null"})`;
      if (op === "in") return `.inFilter(${column}, ${asText(value)}.split(',').map((e) => e.trim()).where((e) => e.isNotEmpty).toList())`;
      void stream;
      return `.${POSTGREST_FILTER[op as keyof typeof POSTGREST_FILTER]}(${column}, ${op === "like" || op === "ilike" ? asText(value) : value.expr})`;
    })
    .join("");
}

const supabaseOrderCalls = (order: readonly SupabaseOrder[] | undefined): string => (order ?? []).map((o) => `.order(${printExpr(dartString(o.column), 0, 0)}, ascending: ${o.ascending})`).join("");

/**
 * The statements of a Supabase block (no indentation) and whether it awaits (the widget may be gone afterwards). `null` when the block
 * cannot be exported (already diagnosed).
 */
/** Whether a flow uses a given device block. */
function hasDeviceBlock(doc: ProjectDocument, type: string): boolean {
  const scan = (v: unknown): boolean => {
    if (Array.isArray(v)) return v.some((x) => scan(x));
    if (!v || typeof v !== "object") return false;
    if ((v as { type?: unknown }).type === type) return true;
    return Object.values(v).some(scan);
  };
  return scan(doc.screens) || scan(doc.components) || scan(doc.functions) || scan(doc.routing);
}

/** Monetization & analytics flow blocks. */
function monetizationBlock(g: FlowGen, step: Extract<Step, { type: "analytics" | "adMob" | "iap" }>, scope: ReadonlyMap<string, FlowType>): { lines: string[]; awaits: boolean } {
  const text = (op: Operand | undefined, fallback = "''") => asText(op ? flowOperand(g, op, scope) : { expr: fallback, type: "string" });
  const target = (id: string | undefined, what: string) => claimVariable(g.ctx, id ? getVariable(g.ctx.doc, id) : undefined, what, g.nodeId);
  const lines: string[] = [];
  if (step.type === "analytics") {
    requirePackage(g, "analytics");
    const params = step.params ? `parameters: ${text(step.params)}` : "";
    lines.push(`await FirebaseAnalytics.instance.logEvent(name: ${text({ type: "value", value: step.eventName })}${params ? `, ${params}` : ""});`);
  } else if (step.type === "adMob") {
    requirePackage(g, "adMob");
    lines.push("await MobileAds.instance.initialize();");
    if (step.format === "interstitial") lines.push(`await InterstitialAd.load(adUnitId: ${text({ type: "value", value: step.adUnitId })}, request: const AdRequest(), adLoadCallback: InterstitialAdLoadCallback(onAdLoaded: (InterstitialAd ad) { ad.show(); }, onAdFailedToLoad: (LoadAdError error) {}));`);
  } else {
    requirePackage(g, "iap");
    const variable = target(step.variableId, "A product price");
    lines.push(`final products = await InAppPurchase.instance.queryProductDetails({${text({ type: "value", value: step.productId })}});`);
    if (variable) lines.push(`if (products.productDetails.isNotEmpty) { ${writeState(variable, `products.productDetails.first.price`)}; }`);
  }
  return { lines, awaits: true };
}

/** Push messaging (FCM) and local file storage flow blocks. */
function cloudStorageBlock(g: FlowGen, step: Extract<Step, { type: "fcm" | "fileStorage" }>, scope: ReadonlyMap<string, FlowType>): { lines: string[]; awaits: boolean } {
  const text = (op: Operand | undefined, fallback = "''") => asText(op ? flowOperand(g, op, scope) : { expr: fallback, type: "string" });
  const target = (id: string | undefined, what: string) => claimVariable(g.ctx, id ? getVariable(g.ctx.doc, id) : undefined, what, g.nodeId);
  const n = ++g.seq;
  const lines: string[] = [];
  if (step.type === "fcm") {
    requirePackage(g, "fcm");
    const messaging = "FirebaseMessaging.instance";
    if (step.op === "permission") lines.push(`await ${messaging}.requestPermission();`);
    else if (step.op === "subscribe") lines.push(`await ${messaging}.subscribeToTopic(${text(step.topic)});`);
    else if (step.op === "unsubscribe") lines.push(`await ${messaging}.unsubscribeFromTopic(${text(step.topic)});`);
    else {
      const variable = target(step.variableId, "An FCM token");
      lines.push(`final token${n} = await ${messaging}.getToken();`);
      if (variable) lines.push(`${writeState(variable, `token${n} ?? ''`)};`);
    }
    return { lines, awaits: true };
  }
  requirePackage(g, "fileStorage");
  g.ctx.flowImports.add("import 'dart:io' show File;");
  lines.push(`final dir${n} = await getApplicationDocumentsDirectory();`);
  lines.push(`final file${n} = File('\${dir${n}.path}/\${${text(step.filename)}}');`);
  if (step.op === "save") lines.push(`await file${n}.writeAsString(${text(step.data)});`);
  else if (step.op === "delete") lines.push(`if (await file${n}.exists()) { await file${n}.delete(); }`);
  else {
    const variable = target(step.variableId, "A file read");
    lines.push(`if (await file${n}.exists()) { ${variable ? `${writeState(variable, `await file${n}.readAsString()`)};` : `await file${n}.readAsString();`} }`);
  }
  return { lines, awaits: true };
}

/** Device services: local notifications, permission requests and image picking. */
function deviceBlock(g: FlowGen, step: Extract<Step, { type: "localNotification" | "permission" | "imagePicker" }>, scope: ReadonlyMap<string, FlowType>): { lines: string[]; awaits: boolean } | null {
  const text = (op: Operand | undefined, fallback = "''") => asText(op ? flowOperand(g, op, scope) : { expr: fallback, type: "string" });
  const target = (id: string | undefined, what: string) => claimVariable(g.ctx, id ? getVariable(g.ctx.doc, id) : undefined, what, g.nodeId);
  const lines: string[] = [];
  if (step.type === "localNotification") {
    requirePackage(g, "notification");
    g.ctx.flowImports.add(`import '${relativeImport(g.ctx.currentPath, DEVICE_NOTIFICATIONS_PATH)}';`);
    lines.push(`await showStudioNotification(${text(step.title)}, ${text(step.body)});`);
  } else if (step.type === "permission") {
    requirePackage(g, "permission");
    lines.push(`await Permission.${step.permission}.request();`);
  } else {
    requirePackage(g, "imagePicker");
    const variable = target(step.variableId, "A picked image");
    const n = ++g.seq;
    lines.push(`final picked${n} = await ImagePicker().pickImage(source: ImageSource.${step.source});`);
    if (variable) lines.push(`if (picked${n} != null) { ${writeState(variable, `picked${n}.path`)}; }`);
  }
  return { lines, awaits: true };
}

/** Firebase Auth + Firestore flow blocks. Config comes from `--dart-define`s in `lib/shared/firebase.dart`. */
function firebaseBlock(g: FlowGen, step: Extract<Step, { type: "firebaseAuth" | "firestore" }>, scope: ReadonlyMap<string, FlowType>): { lines: string[]; awaits: boolean } | null {
  const str = (v: string) => printExpr(dartString(v), 0, 0);
  const text = (op: Operand | undefined, fallback = "''") => asText(op ? flowOperand(g, op, scope) : { expr: fallback, type: "string" });
  const target = (id: string | undefined, what: string) => claimVariable(g.ctx, id ? getVariable(g.ctx.doc, id) : undefined, what, g.nodeId);
  const n = ++g.seq;
  const lines: string[] = [];
  if (step.type === "firebaseAuth") {
    requirePackage(g, "firebaseAuth");
    const auth = "FirebaseAuth.instance";
    if (step.op === "signOut") lines.push(`await ${auth}.signOut();`);
    else if (step.op === "signUp") lines.push(`await ${auth}.createUserWithEmailAndPassword(email: ${text(step.email)}, password: ${text(step.password)});`);
    else lines.push(`await ${auth}.signInWithEmailAndPassword(email: ${text(step.email)}, password: ${text(step.password)});`);
    return { lines, awaits: true };
  }
  requirePackage(g, "cloudFirestore");
  const collection = `FirebaseFirestore.instance.collection(${str(step.collection)})`;
  const doc = step.documentId ? `${collection}.doc(${text(step.documentId)})` : `${collection}.doc()`;
  if (step.op === "get") {
    const variable = target(step.variableId, "A Firestore read");
    if (!variable) return null;
    lines.push(`final snapshot${n} = await ${step.documentId ? doc : collection}.get();`);
    lines.push(`${writeState(variable, step.documentId ? `snapshot${n}.data() ?? {}` : `snapshot${n}.docs.map((d) => d.data()).toList()`)};`);
  } else if (step.op === "add") {
    g.ctx.flowImports.add(DART_CONVERT_IMPORT);
    lines.push(`await ${collection}.add(jsonDecode(${text(step.data, "'{}'")}) as Map<String, dynamic>);`);
  } else if (step.op === "set") {
    g.ctx.flowImports.add(DART_CONVERT_IMPORT);
    lines.push(`await ${doc}.set(jsonDecode(${text(step.data, "'{}'")}) as Map<String, dynamic>);`);
  } else {
    lines.push(`await ${doc}.delete();`);
  }
  return { lines, awaits: true };
}

function supabaseBlock(g: FlowGen, step: Extract<Step, { type: `supabase${string}` }>, scope: ReadonlyMap<string, FlowType>): { lines: string[]; awaits: boolean } | null {
  const client = "Supabase.instance.client";
  const str = (v: string) => printExpr(dartString(v), 0, 0);
  const text = (op: Operand | undefined, fallback = "''") => asText(op ? flowOperand(g, op, scope) : { expr: fallback, type: "string" });
  const target = (id: string | undefined, what: string) => claimVariable(g.ctx, id ? getVariable(g.ctx.doc, id) : undefined, what, g.nodeId);
  const n = ++g.seq;
  const lines: string[] = [];
  switch (step.type) {
    case "supabaseAuth": {
      const auth = `${client}.auth`;
      if (step.op === "signOut") lines.push(`await ${auth}.signOut();`);
      else if (step.op === "signUp") lines.push(`await ${auth}.signUp(email: ${text(step.email)}, password: ${text(step.password)});`);
      else if (step.op === "signIn") lines.push(`await ${auth}.signInWithPassword(email: ${text(step.email)}, password: ${text(step.password)});`);
      else if (step.op === "magicLink") lines.push(`await ${auth}.signInWithOtp(email: ${text(step.email)});`);
      else if (step.op === "resetPassword") lines.push(`await ${auth}.resetPasswordForEmail(${text(step.email)});`);
      else if (step.op === "oauth") lines.push(`await ${auth}.signInWithOAuth(OAuthProvider.${step.provider ?? "google"});`);
      else {
        g.ctx.flowImports.add(DART_CONVERT_IMPORT);
        lines.push(`await ${auth}.updateUser(UserAttributes(data: jsonDecode(${text(step.data)}) as Map<String, dynamic>));`);
      }
      return { lines, awaits: true };
    }
    case "supabaseTable": {
      const table = `${client}.from(${str(step.table)})`;
      const filters = supabaseFilterCalls(g, step.filters, scope, false);
      if (step.op === "insert" || step.op === "update" || step.op === "upsert") g.ctx.flowImports.add(DART_CONVERT_IMPORT);
      const data = `jsonDecode(${text(step.data)})`;
      if (step.op === "select") {
        const variable = target(step.variableId, "A Supabase select");
        if (!variable) return null;
        const range = step.offset ? `.range(${step.offset}, ${step.offset + (step.limit ?? 1000) - 1})` : step.limit ? `.limit(${step.limit})` : "";
        const tail = step.single ? ".maybeSingle()" : "";
        lines.push(`final rows${n} = await ${table}.select(${step.columns ? str(step.columns) : ""})${filters}${supabaseOrderCalls(step.order)}${range}${tail};`, "if (!context.mounted) return;", `${writeState(variable, `rows${n}`)};`);
      } else if (step.op === "insert") lines.push(`await ${table}.insert(${data});`);
      else if (step.op === "upsert") lines.push(`await ${table}.upsert(${data}${step.onConflict ? `, onConflict: ${str(step.onConflict)}` : ""});`);
      else if (step.op === "update") lines.push(`await ${table}.update(${data} as Map<String, dynamic>)${filters};`);
      else lines.push(`await ${table}.delete()${filters};`);
      return { lines, awaits: true };
    }
    case "supabaseRpc": {
      g.ctx.flowImports.add(DART_CONVERT_IMPORT);
      const variable = step.variableId ? target(step.variableId, "A Supabase function call") : null;
      if (step.variableId && !variable) return null;
      const call = `${client}.rpc(${str(step.name)}${step.args ? `, params: jsonDecode(${text(step.args)}) as Map<String, dynamic>?` : ""})`;
      if (variable) lines.push(`final result${n} = await ${call};`, "if (!context.mounted) return;", `${writeState(variable, `result${n}`)};`);
      else lines.push(`await ${call};`);
      return { lines, awaits: true };
    }
    case "supabaseFunction": {
      g.ctx.flowImports.add(DART_CONVERT_IMPORT);
      const variable = step.variableId ? target(step.variableId, "A Supabase Edge Function call") : null;
      if (step.variableId && !variable) return null;
      const call = `${client}.functions.invoke(${str(step.name)}${step.body ? `, body: jsonDecode(${text(step.body)})` : ""})`;
      if (variable) lines.push(`final response${n} = await ${call};`, "if (!context.mounted) return;", `${writeState(variable, `response${n}.data`)};`);
      else lines.push(`await ${call};`);
      return { lines, awaits: true };
    }
    case "supabaseStorage": {
      const bucket = `${client}.storage.from(${str(step.bucket)})`;
      const path = text(step.path);
      if (step.op === "remove") {
        lines.push(`await ${bucket}.remove(${path}.split(',').map((e) => e.trim()).where((e) => e.isNotEmpty).toList());`);
        return { lines, awaits: true };
      }
      const variable = target(step.into, "A Supabase storage URL");
      if (!variable) return null;
      if (step.op === "publicUrl") {
        lines.push(`${writeState(variable, `${bucket}.getPublicUrl(${path})`)};`);
        return { lines, awaits: false };
      }
      lines.push(`final url${n} = await ${bucket}.createSignedUrl(${path}, ${step.seconds ?? 3600});`, "if (!context.mounted) return;", `${writeState(variable, `url${n}`)};`);
      return { lines, awaits: true };
    }
    case "supabaseUser": {
      lines.push(`final user${n} = ${client}.auth.currentUser;`);
      const fills: [string | undefined, string, string][] = [
        [step.idInto, "A Supabase user step", `user${n}?.id ?? ''`],
        [step.emailInto, "A Supabase user step", `user${n}?.email ?? ''`],
        [step.signedInInto, "A Supabase user step", `user${n} != null`],
      ];
      for (const [id, what, expr] of fills) {
        if (!id) continue;
        const variable = target(id, what);
        if (!variable) return null;
        lines.push(`${writeState(variable, expr)};`);
      }
      return { lines, awaits: false };
    }
    case "supabaseStream": {
      const variable = target(step.variableId, "A Supabase stream");
      if (!variable) return null;
      requireSupabaseStreams(g.ctx);
      const stream = `${client}.from(${str(step.table)}).stream(primaryKey: [${str(step.primaryKey)}])${supabaseFilterCalls(g, step.filters, scope, true)}${supabaseOrderCalls(step.order)}${step.limit ? `.limit(${step.limit})` : ""}`;
      lines.push(`listenSupabaseStream(${str(step.key)}, ${stream}, (rows${n}) {`, "  if (!context.mounted) return;", `  ${writeState(variable, `rows${n}`)};`, "});");
      return { lines, awaits: false };
    }
    case "supabaseStreamStop":
      requireSupabaseStreams(g.ctx);
      return { lines: [`stopSupabaseStream(${str(step.key)});`], awaits: false };
  }
}

const asText = (o: { expr: string; type: FlowType }): string => (o.type === "string" ? o.expr : `(${o.expr}).toString()`);
const PREFS_GETTER = { string: "getString", int: "getInt", double: "getDouble", bool: "getBool" } as const;
const PREFS_SETTER = { string: "setString", int: "setInt", double: "setDouble", bool: "setBool" } as const;
const HAPTIC_DART = { light: "lightImpact", medium: "mediumImpact", heavy: "heavyImpact", selection: "selectionClick", vibrate: "vibrate" } as const;

/** `value`'s Dart expression with null-safety applied (`bool? value` → `(value ?? false)`), and its type. */
function eventOperand(g: FlowGen): { expr: string; type: FlowType } | null {
  const m = /^(String|bool|double|int)(\?)? value$/.exec(g.signature);
  if (!m) {
    diagnose(g.ctx, "error", "codegen/flow-event", "This flow uses the event value, but the widget's callback has none; exported with an empty value.", g.nodeId);
    return null;
  }
  const type = ({ String: "string", bool: "bool", double: "double", int: "int" } as const)[m[1] as "String"];
  if (!m[2]) return { expr: "value", type };
  return { expr: `(value ?? ${DART_DEFAULT[m[1] as keyof typeof DART_DEFAULT]})`, type };
}

function flowOperand(g: FlowGen, op: Operand, outputs: ReadonlyMap<string, FlowType>): { expr: string; type: FlowType } {
  switch (op.type) {
    case "value":
      return typeof op.value === "string"
        ? { expr: printExpr(itemString(op.value, g.ctx, g.nodeId), 0, 0), type: "string" } // `{{state.x}}`, `{{out.y}}` and `{{event}}` work in typed text too
        : typeof op.value === "boolean"
          ? { expr: String(op.value), type: "bool" }
          : { expr: printExpr(dartNumber(op.value), 0, 0), type: Number.isInteger(op.value) ? "int" : "double" };
    case "variable": {
      const v = claimVariable(g.ctx, getVariable(g.ctx.doc, op.variableId), "A flow value", g.nodeId);
      if (v?.type === "json") {
        diagnose(g.ctx, "error", "codegen/flow-json", `"${v.name}" is a JSON variable and cannot be used as a value; use Get from JSON.`, g.nodeId);
        return { expr: "''", type: "string" };
      }
      return v ? { expr: readState(v, g.ctx.readMode, g.ctx), type: v.type as FlowType } : { expr: "''", type: "string" };
    }
    case "event":
      return eventOperand(g) ?? { expr: "''", type: "string" };
    case "output": {
      const type = outputs.get(op.name);
      if (!type) diagnose(g.ctx, "error", "codegen/flow-output", `"${op.name}" is not the output of an earlier call step; exported as an empty value.`, g.nodeId);
      return type ? { expr: op.name, type } : { expr: "''", type: "string" };
    }
  }
}

function flowCondition(g: FlowGen, c: Condition, outputs: ReadonlyMap<string, FlowType>, nested = false): string {
  if (c.type === "not") return `!(${flowCondition(g, c.item, outputs)})`;
  if (c.type === "and" || c.type === "or") {
    const joined = c.items.map((i) => flowCondition(g, i, outputs, true)).join(c.type === "and" ? " && " : " || ");
    return nested ? `(${joined})` : joined;
  }
  return `${flowOperand(g, c.left, outputs).expr} ${COMPARE_DART[c.op]} ${flowOperand(g, c.right, outputs).expr}`;
}

const pad = (level: number) => "  ".repeat(level);

type BranchStep = Extract<Step, { type: "if" | "elseIf" }>;
/**
 * Dart statements for `if`, folding a leading chain of `elseIf` steps into real `else if` clauses.
 * A standalone `elseIf` becomes a plain `if` (validation still checks its condition).
 */
function ifChain(g: FlowGen, step: BranchStep, level: number, outputs: Map<string, FlowType>, startGuard: boolean): { lines: string[]; guard: boolean } {
  const out: string[] = [];
  const indent = pad(level);
  const emit = (node: BranchStep, keyword: "if" | "else if", closePrevious: boolean): boolean => {
    out.push(`${indent}${closePrevious ? "} " : ""}${keyword} (${flowCondition(g, node.condition, outputs)}) {`);
    const yes = flowSteps(g, node.then, level + 1, outputs, startGuard);
    out.push(...yes.lines);
    let after = yes.guard;
    const otherwise = node.else;
    if (otherwise && otherwise.length === 1 && otherwise[0].type === "elseIf") {
      after = emit(otherwise[0], "else if", true) || after;
    } else if (otherwise) {
      out.push(`${indent}} else {`);
      const no = flowSteps(g, otherwise, level + 1, outputs, startGuard);
      out.push(...no.lines);
      after = after || no.guard;
    }
    out.push(`${indent}}`);
    return after;
  };
  return { lines: out, guard: emit(step, "if", false) };
}

/**
 * Dart statements of `steps`, indented `level` times. `outputs` are the call outputs visible so far (branches see a copy);
 * `guard` says an await ran just before (the widget may be gone), and is returned for what follows.
 */
function flowSteps(g: FlowGen, steps: readonly Step[], level: number, outputs: Map<string, FlowType>, startGuard = false): { lines: string[]; guard: boolean } {
  const out: string[] = [];
  const scope = new Map(outputs);
  let guard = startGuard;
  const emit = (line: string) => out.push(`${pad(level)}${line}`);
  const previousGen = g.ctx.flowGen;
  const previousScope = g.ctx.flowScope;
  g.ctx.flowGen = g;
  g.ctx.flowScope = scope;
  for (const step of steps) {
    // After an await the widget may be gone: check before touching `context`/`ref` again.
    if (guard && step.type !== "wait" && step.type !== "terminate") {
      emit("if (!context.mounted) return;");
      guard = false;
    }
    switch (step.type) {
      case "navigate":
      case "back": {
        const r = resolveAction(step, "", g.ctx, g.nodeId);
        if (r) emit(`${r.call};`);
        break;
      }
      case "update": {
        const v = claimVariable(g.ctx, getVariable(g.ctx.doc, step.variableId), "A flow update", g.nodeId);
        if (!v) break;
        const write = (expr: string) => emit(`${writeState(v, expr)};`);
        if (step.op === "toggle") write(`!${readState(v, "read")}`);
        else if (step.op === "reset") write(stateLiteral(v.type, v.initial));
        else if (step.op === "set") {
          if (!step.value) break;
          const val = step.value.type === "value" ? null : flowOperand(g, step.value, scope);
          if (!val) write(stateLiteral(v.type, (step.value as { value: string | number | boolean }).value));
          else write(v.type === "double" && val.type === "int" ? `${val.expr}.toDouble()` : val.expr);
        } else {
          const amount = step.value ? flowOperand(g, step.value, scope).expr : "1";
          write(`${readState(v, "read")} ${step.op === "increment" ? "+" : "-"} ${amount}`);
        }
        break;
      }
      case "call": {
        const args = (step.args ?? []).map((a) => flowOperand(g, a, scope));
        const declared = declaredCall(g.ctx, step.name, args.map((a) => ({ dart: flowDartType(a.type), expr: a.expr })), g.nodeId);
        const params = declared ? declared.params : args.map((a, i) => `${flowDartType(a.type)} arg${i + 1}`).join(", ");
        const inferred = step.output ? flowDartType(step.output.type) : "void";
        if (declared?.returns && step.output && declared.returns !== inferred) {
          diagnose(g.ctx, "error", "codegen/call-result", `Function "${step.name}" returns ${declared.returns}, but its result is saved as ${inferred}.`, g.nodeId);
        }
        const returns = declared?.returns ?? inferred;
        registerFunction(g.ctx, step.name, params, step.await ? `Future<${returns}>` : returns, g.nodeId);
        const invoke = `${step.await ? "await " : ""}${step.name}(${["ref", ...(declared ? declared.exprs : args.map((a) => a.expr))].join(", ")})`;
        const keep = step.output && g.used.has(step.output.name) ? step.output : undefined;
        if (step.onError) {
          // On failure run the error steps and stop: the flow never continues with a missing output.
          if (keep) emit(`final ${flowDartType(keep.type)} ${keep.name};`);
          emit("try {");
          out.push(`${pad(level + 1)}${keep ? `${keep.name} = ` : ""}${invoke};`);
          emit("} catch (_) {");
          const inner = flowSteps(g, step.onError, level + 1, scope, true);
          out.push(...inner.lines, `${pad(level + 1)}return;`);
          emit("}");
        } else if (keep) emit(`final ${flowDartType(keep.type)} ${keep.name} = ${invoke};`);
        else emit(`${invoke};`);
        if (step.await) guard = true;
        if (keep) scope.set(keep.name, keep.type);
        break;
      }
      case "if":
      case "elseIf": {
        const chain = ifChain(g, step, level, scope, guard);
        out.push(...chain.lines);
        guard = chain.guard;
        break;
      }
      case "forEach": {
        const list = getVariable(g.ctx.doc, step.listVariableId);
        const item = getVariable(g.ctx.doc, step.itemVariableId);
        const index = step.indexVariableId ? getVariable(g.ctx.doc, step.indexVariableId) : undefined;
        if (!list || !item) break;
        const n = ++g.seq;
        const loopVar = `i${n}`;
        const cap = Math.min(step.max ?? FLOW_REPEAT_MAX, FLOW_REPEAT_MAX);
        out.push(`${pad(level)}final items${n} = (${readState(list, "read")} as List?) ?? const <Object?>[];`);
        out.push(`${pad(level)}for (var ${loopVar} = 0; ${loopVar} < items${n}.length.clamp(0, ${cap}); ${loopVar}++) {`);
        out.push(`${pad(level + 1)}${writeState(item, `items${n}[${loopVar}]`)};`);
        if (index) out.push(`${pad(level + 1)}${writeState(index, loopVar)};`);
        const inner = flowSteps(g, step.body, level + 1, scope, flowIsAsync(step.body) || guard);
        out.push(...inner.lines);
        out.push(`${pad(level)}}`);
        guard = guard || inner.guard;
        break;
      }
      case "setMany": {
        const inner = flowSteps(g, step.changes.map((change): Step => ({ type: "update", ...change })), level, scope, guard);
        out.push(...inner.lines);
        guard = guard || inner.guard;
        break;
      }
      case "log": {
        g.ctx.flowImports.add("import 'package:flutter/foundation.dart';");
        emit(`debugPrint(${asText(flowOperand(g, step.message, scope))});`);
        break;
      }
      case "setAsync": {
        const status = claimVariable(g.ctx, getVariable(g.ctx.doc, step.statusVariableId), "An async status variable", g.nodeId);
        const data = step.dataVariableId ? claimVariable(g.ctx, getVariable(g.ctx.doc, step.dataVariableId), "Async data", g.nodeId) : undefined;
        const error = step.errorVariableId ? claimVariable(g.ctx, getVariable(g.ctx.doc, step.errorVariableId), "Async error", g.nodeId) : undefined;
        const phase = step.op === "start" ? "loading" : step.op === "success" ? "data" : "error";
        if (status) emit(`${writeState(status, printExpr(dartString(phase), 0, 0))};`);
        if (step.op === "success" && data) {
          g.ctx.flowImports.add(DART_CONVERT_IMPORT);
          const value = step.data ? asText(flowOperand(g, step.data, scope)) : "null";
          emit(`${writeState(data, `jsonDecode(${value})`)};`);
        }
        if (step.op === "failure" && error) {
          const message = step.message ? asText(flowOperand(g, step.message, scope)) : "''";
          emit(`${writeState(error, message)};`);
        }
        break;
      }
      case "streamListen": {
        const connection = getConnection(g.ctx.doc, step.connectionId);
        const endpoint = getEndpoint(g.ctx.doc, step.connectionId, step.endpointId);
        const variable = claimVariable(g.ctx, getVariable(g.ctx.doc, step.variableId), "A stream variable", g.nodeId);
        if (!connection || !endpoint || !variable) {
          diagnose(g.ctx, "error", "codegen/stream-missing", "A stream block points at a missing endpoint or variable; it was skipped.", g.nodeId);
          break;
        }
        requireStreams(g.ctx);
        g.ctx.flowImports.add(`import '${relativeImport(g.ctx.currentPath, API_PATH)}';`);
        const key = printExpr(dartString(step.key), 0, 0);
        emit(`listenStream(${key}, ${connectionClass(connection)}.${endpoint.name}(), (data) {`);
        emit("  if (!context.mounted) return;");
        emit(`  ${writeState(variable, "data")};`);
        emit("});");
        break;
      }
      case "streamStop": {
        requireStreams(g.ctx);
        emit(`stopStream(${printExpr(dartString(step.key), 0, 0)});`);
        break;
      }
      case "cacheSet": {
        requirePackage(g, "storage");
        requireOfflineCache(g.ctx);
        emit(`await OfflineCache.write(${printExpr(dartString(step.key), 0, 0)}, ${asText(flowOperand(g, step.value, scope))});`);
        break;
      }
      case "cacheGet": {
        requirePackage(g, "storage");
        requireOfflineCache(g.ctx);
        const v = claimVariable(g.ctx, getVariable(g.ctx.doc, step.variableId), "A cache variable", g.nodeId);
        if (!v) break;
        const n = ++g.seq;
        emit(`final cached${n} = await OfflineCache.read(${printExpr(dartString(step.key), 0, 0)});`);
        emit(`if (cached${n} != null) {`);
        out.push(`${pad(level + 1)}${writeState(v, `jsonDecode(cached${n})`)};`);
        emit("}");
        g.ctx.flowImports.add(DART_CONVERT_IMPORT);
        break;
      }

      case "repeat": {
        const count = flowOperand(g, step.count, scope);
        g.loopDepth += 1;
        const index = g.loopDepth === 1 ? "i" : `i${g.loopDepth}`;
        const total = count.type === "double" ? `${count.expr}.round()` : count.expr;
        emit(`for (var ${index} = 0; ${index} < ${total}.clamp(0, ${FLOW_REPEAT_MAX}); ${index}++) {`);
        const inner = flowSteps(g, step.body, level + 1, scope, flowIsAsync(step.body) || guard);
        g.loopDepth -= 1;
        out.push(...inner.lines);
        emit("}");
        guard = guard || inner.guard;
        break;
      }
      case "while": {
        g.loopDepth += 1;
        const counter = g.loopDepth === 1 ? "n" : `n${g.loopDepth}`;
        emit(`var ${counter} = 0;`);
        emit(`while (${flowCondition(g, step.condition, scope)} && ${counter}++ < ${FLOW_WHILE_MAX}) {`);
        const inner = flowSteps(g, step.body, level + 1, scope, flowIsAsync(step.body) || guard);
        g.loopDepth -= 1;
        out.push(...inner.lines);
        emit("}");
        guard = guard || inner.guard;
        break;
      }
      case "snackbar": {
        const message = printExpr(itemString(step.message, g.ctx, g.nodeId), 0, 0);
        emit(`ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(${message})));`);
        break;
      }
      case "dialog": {
        const text = (v: string) => printExpr(itemString(v, g.ctx, g.nodeId), 0, 0);
        const n = ++g.seq;
        const actions = [
          ...(step.cancelLabel ? [`TextButton(onPressed: () => Navigator.of(dialogContext).pop(false), child: Text(${text(step.cancelLabel)})),`] : []),
          `FilledButton(onPressed: () => Navigator.of(dialogContext).pop(true), child: Text(${text(step.confirmLabel ?? "OK")})),`,
        ];
        emit(`final confirmed${n} = await showDialog<bool>(`);
        emit("  context: context,");
        emit("  builder: (dialogContext) => AlertDialog(");
        emit(`    title: Text(${text(step.title)}),`);
        if (step.message) emit(`    content: Text(${text(step.message)}),`);
        emit("    actions: [");
        for (const a of actions) emit(`      ${a}`);
        emit("    ],");
        emit("  ),");
        emit(");");
        emit("if (!context.mounted) return;");
        emit(`if (confirmed${n} == true) {`);
        const then = flowSteps(g, step.then, level + 1, scope, false);
        out.push(...then.lines);
        let after = then.guard;
        if (step.else) {
          emit("} else {");
          const other = flowSteps(g, step.else, level + 1, scope, false);
          out.push(...other.lines);
          after = after || other.guard;
        }
        emit("}");
        guard = after;
        break;
      }
      case "validateForm": {
        g.ctx.usesForm = true;
        emit("if (_formKey.currentState?.validate() ?? false) {");
        const ok = flowSteps(g, step.then, level + 1, scope, guard);
        out.push(...ok.lines);
        let after = ok.guard;
        if (step.else) {
          emit("} else {");
          const bad = flowSteps(g, step.else, level + 1, scope, guard);
          out.push(...bad.lines);
          after = after || bad.guard;
        }
        emit("}");
        guard = step.else ? after : guard || after;
        break;
      }
      case "sheet": {
        const text = (v: string) => printExpr(itemString(v, g.ctx, g.nodeId), 0, 0);
        emit("await showModalBottomSheet<void>(");
        emit("  context: context,");
        emit("  builder: (sheetContext) => SafeArea(");
        emit("    child: Padding(");
        emit("      padding: const EdgeInsets.all(24),");
        emit("      child: Column(");
        emit("        mainAxisSize: MainAxisSize.min,");
        emit("        crossAxisAlignment: CrossAxisAlignment.start,");
        emit("        children: [");
        if (step.title) {
          emit(`          Text(${text(step.title)}, style: Theme.of(sheetContext).textTheme.titleLarge),`);
          emit("          const SizedBox(height: 8),");
        }
        emit(`          Text(${text(step.message)}),`);
        emit("        ],");
        emit("      ),");
        emit("    ),");
        emit("  ),");
        emit(");");
        guard = true;
        break;
      }
      case "endpoint":
      case "http": {
        if (step.type === "http") requirePackage(g, "http");
        const n = ++g.seq;
        let request: string;
        if (step.type === "endpoint") {
          const connection = getConnection(g.ctx.doc, step.connectionId);
          const endpoint = getEndpoint(g.ctx.doc, step.connectionId, step.endpointId);
          if (!connection || !endpoint) {
            diagnose(g.ctx, "error", "codegen/endpoint-missing", "An endpoint block points at a connection or endpoint that no longer exists; it was skipped.", g.nodeId);
            break;
          }
          g.ctx.flowImports.add(`import '${relativeImport(g.ctx.currentPath, API_PATH)}';`);
          const args = endpoint.inputs.map((input) => {
            const arg = step.args[input.name];
            const value = arg ? flowOperand(g, arg, scope) : { expr: input.type === "string" ? "''" : input.type === "bool" ? "false" : "0", type: (input.type === "string" ? "string" : input.type === "bool" ? "bool" : "int") as FlowType };
            return `${input.name}: ${input.type === "string" ? asText(value) : value.expr}`;
          });
          request = `await ${connectionClass(connection)}.${endpoint.name}(${args.join(", ")})`;
        } else {
          const url = asText(flowOperand(g, step.url, scope));
          const uri = `Uri.parse(${url})`;
          const call =
            step.method === "GET"
              ? `http.get(${uri})`
              : `http.${step.method.toLowerCase()}(${uri}${step.json ? ", headers: const {'Content-Type': 'application/json'}" : ""}${step.body ? `, body: ${asText(flowOperand(g, step.body, scope))}` : ""})`;
          request = `await ${call}.timeout(const Duration(seconds: 30))`;
        }
        const keeps = [
          step.output && g.used.has(step.output.name) ? { name: step.output.name, type: "string" as const, read: "body" } : null,
          step.status && g.used.has(step.status.name) ? { name: step.status.name, type: "int" as const, read: "statusCode" } : null,
        ].filter((k): k is { name: string; type: "string" | "int"; read: string } => k !== null);
        const bindings = step.result ?? [];
        if (bindings.length > 0) {
          requireJsonUtil(g.ctx);
          g.ctx.flowImports.add(DART_CONVERT_IMPORT);
        }
        const res = `response${n}`;
        const emitBindings = (indent: string) => {
          out.push(`${indent}final decoded${n} = decodeJsonSafe(${res}.body);`);
          for (const binding of bindings) {
            const v = claimVariable(g.ctx, getVariable(g.ctx.doc, binding.variableId), "A response binding", g.nodeId);
            if (!v) continue;
            const path = printExpr(dartString(binding.path), 0, 0);
            const read = (fn: string, fallback: string) => `${fn}(decoded${n}, ${path}) ?? ${fallback}`;
            const expr = v.type === "json" ? `jsonAt(decoded${n}, ${path})`
              : v.type === "string" ? read("jsonStringAt", "''")
              : v.type === "int" ? read("jsonIntAt", "0")
              : v.type === "double" ? read("jsonDoubleAt", "0.0")
              : read("jsonBoolAt", "false");
            out.push(`${indent}${writeState(v, expr)};`);
          }
        };
        const needsResponse = keeps.length > 0 || bindings.length > 0;
        if (step.onError) {
          // On failure run the error steps and stop: the flow never continues with a missing output.
          for (const k of keeps) emit(`final ${flowDartType(k.type)} ${k.name};`);
          emit("try {");
          out.push(`${pad(level + 1)}${needsResponse ? `final ${res} = ` : ""}${request};`);
          for (const k of keeps) out.push(`${pad(level + 1)}${k.name} = ${res}.${k.read};`);
          if (bindings.length) emitBindings(pad(level + 1));
          emit("} catch (_) {");
          const inner = flowSteps(g, step.onError, level + 1, scope, true);
          out.push(...inner.lines, `${pad(level + 1)}return;`);
          emit("}");
        } else if (needsResponse) {
          emit(`final ${res} = ${request};`);
          for (const k of keeps) emit(`final ${flowDartType(k.type)} ${k.name} = ${res}.${k.read};`);
          if (bindings.length) emitBindings(pad(level));
        } else emit(`${request};`);
        guard = true;
        for (const k of keeps) scope.set(k.name, k.type);
        break;
      }
      case "analytics":
      case "adMob":
      case "iap": {
        const block = monetizationBlock(g, step, scope);
        if (step.onError) {
          emit("try {");
          for (const line of block.lines) out.push(`${pad(level + 1)}${line}`);
          emit("} catch (_) {");
          const inner = flowSteps(g, step.onError, level + 1, scope, true);
          out.push(...inner.lines, `${pad(level + 1)}return;`);
          emit("}");
        } else out.push(...block.lines.map((line) => `${pad(level)}${line}`));
        guard = block.awaits;
        break;
      }
      case "fcm":
      case "fileStorage": {
        if (step.type === "fcm" && !firebaseConnection(g.ctx.doc)) {
          diagnose(g.ctx, "error", "codegen/fcm-missing", "An FCM block needs a Firebase connection; it was skipped.", g.nodeId);
          break;
        }
        const block = cloudStorageBlock(g, step, scope);
        if (step.onError) {
          emit("try {");
          for (const line of block.lines) out.push(`${pad(level + 1)}${line}`);
          emit("} catch (_) {");
          const inner = flowSteps(g, step.onError, level + 1, scope, true);
          out.push(...inner.lines, `${pad(level + 1)}return;`);
          emit("}");
        } else out.push(...block.lines.map((line) => `${pad(level)}${line}`));
        guard = block.awaits;
        break;
      }
      case "localNotification":
      case "permission":
      case "imagePicker": {
        const block = deviceBlock(g, step, scope);
        if (!block) break;
        if (step.onError) {
          emit("try {");
          for (const line of block.lines) out.push(`${pad(level + 1)}${line}`);
          emit("} catch (_) {");
          const inner = flowSteps(g, step.onError, level + 1, scope, true);
          out.push(...inner.lines, `${pad(level + 1)}return;`);
          emit("}");
        } else out.push(...block.lines.map((line) => `${pad(level)}${line}`));
        guard = block.awaits;
        break;
      }
      case "firebaseAuth":
      case "firestore": {
        if (!firebaseConnection(g.ctx.doc)) {
          diagnose(g.ctx, "error", "codegen/firebase-missing", "A Firebase block needs a Firebase connection, which the project does not have; it was skipped.", g.nodeId);
          break;
        }
        const block = firebaseBlock(g, step, scope);
        if (!block) break;
        if (step.onError) {
          emit("try {");
          for (const line of block.lines) out.push(`${pad(level + 1)}${line}`);
          emit("} catch (_) {");
          const inner = flowSteps(g, step.onError, level + 1, scope, true);
          out.push(...inner.lines, `${pad(level + 1)}return;`);
          emit("}");
        } else out.push(...block.lines.map((line) => `${pad(level)}${line}`));
        guard = true;
        break;
      }
      case "supabaseAuth":
      case "supabaseTable":
      case "supabaseRpc":
      case "supabaseFunction":
      case "supabaseStorage":
      case "supabaseUser":
      case "supabaseStream":
      case "supabaseStreamStop": {
        if (!supabaseConnection(g.ctx.doc)) {
          diagnose(g.ctx, "error", "codegen/supabase-missing", "A Supabase block needs a Supabase connection, which the project does not have; it was skipped.", g.nodeId);
          break;
        }
        requirePackage(g, "supabase");
        const block = supabaseBlock(g, step, scope);
        if (!block) break;
        if (step.type !== "supabaseUser" && step.type !== "supabaseStream" && step.type !== "supabaseStreamStop" && step.onError) {
          emit("try {");
          for (const line of block.lines) out.push(`${pad(level + 1)}${line}`);
          emit("} catch (_) {");
          const inner = flowSteps(g, step.onError, level + 1, scope, true);
          out.push(...inner.lines, `${pad(level + 1)}return;`);
          emit("}");
        } else for (const line of block.lines) emit(line);
        guard = block.awaits;
        break;
      }
      case "parseJson": {
        const target = claimVariable(g.ctx, getVariable(g.ctx.doc, step.variableId), "A Parse JSON step", g.nodeId);
        if (!target) break;
        g.ctx.flowImports.add(DART_CONVERT_IMPORT);
        const write = `${writeState(target, `jsonDecode(${asText(flowOperand(g, step.source, scope))})`)};`;
        emit("try {");
        out.push(`${pad(level + 1)}${write}`);
        if (step.onError) {
          // Text that is not JSON: run the error steps and stop.
          emit("} catch (_) {");
          const inner = flowSteps(g, step.onError, level + 1, scope, false);
          out.push(...inner.lines, `${pad(level + 1)}return;`);
          emit("}");
        } else {
          // No error branch: an empty or invalid text (a failed request, say) leaves the variable as it was instead of throwing.
          emit("} on FormatException {");
          out.push(`${pad(level + 1)}// not JSON: keep the previous value`);
          emit("}");
        }
        break;
      }
      case "jsonGet": {
        const from = claimVariable(g.ctx, getVariable(g.ctx.doc, step.variableId), "A Get from JSON step", g.nodeId);
        const into = claimVariable(g.ctx, getVariable(g.ctx.doc, step.into), "A Get from JSON step", g.nodeId);
        if (!from || !into) break;
        if (into.type === "json") {
          diagnose(g.ctx, "error", "codegen/flow-json", `"${into.name}" is a JSON variable; Get from JSON fills a text, number or yes/no variable.`, g.nodeId);
          break;
        }
        requireJsonUtil(g.ctx);
        const n = ++g.seq;
        const reader = { string: "jsonStringAt", int: "jsonIntAt", double: "jsonDoubleAt", bool: "jsonBoolAt" }[into.type];
        emit(`final json${n} = ${reader}(${readState(from, "read")}, ${printExpr(dartString(step.path), 0, 0)});`);
        // Missing path: the variable keeps its value.
        emit(`if (json${n} != null) {`);
        out.push(`${pad(level + 1)}${writeState(into, `json${n}`)};`);
        emit("}");
        break;
      }
      case "storage": {
        const key = printExpr(dartString(step.key), 0, 0);
        if (step.secure) {
          requirePackage(g, "secure");
          const store = "const FlutterSecureStorage()";
          if (step.op === "remove") emit(`await ${store}.delete(key: ${key});`);
          else if (step.op === "save") {
            const val = step.value ? flowOperand(g, step.value, scope) : null;
            if (val) emit(`await ${store}.write(key: ${key}, value: ${val.type === "string" ? val.expr : `(${val.expr}).toString()`});`);
          } else {
            const v = claimVariable(g.ctx, step.variableId ? getVariable(g.ctx.doc, step.variableId) : undefined, "A flow load", g.nodeId);
            if (!v) break;
            if (v.type === "json") {
              diagnose(g.ctx, "error", "codegen/storage-json", `"${v.name}" is a JSON variable; storage loads text, numbers and yes/no values.`, g.nodeId);
              break;
            }
            const n = ++g.seq;
            emit(`final stored${n} = await ${store}.read(key: ${key});`);
            emit("if (!context.mounted) return;");
            if (v.type === "string") {
              emit(`if (stored${n} != null) {`);
              out.push(`${pad(level + 1)}${writeState(v, `stored${n}`)};`);
              emit("}");
            } else {
              const parse = v.type === "bool" ? `stored${n} == null ? null : stored${n} == 'true'` : `${v.type === "int" ? "int" : "double"}.tryParse(stored${n} ?? '')`;
              emit(`final parsed${n} = ${parse};`);
              emit(`if (parsed${n} != null) {`);
              out.push(`${pad(level + 1)}${writeState(v, `parsed${n}`)};`);
              emit("}");
            }
          }
          guard = step.op !== "load";
          break;
        }
        requirePackage(g, "storage");
        const prefs = "(await SharedPreferences.getInstance())";
        if (step.op === "remove") emit(`await ${prefs}.remove(${key});`);
        else if (step.op === "save") {
          const val = step.value ? flowOperand(g, step.value, scope) : null;
          if (val) emit(`await ${prefs}.${PREFS_SETTER[val.type]}(${key}, ${val.expr});`);
        } else {
          const v = claimVariable(g.ctx, step.variableId ? getVariable(g.ctx.doc, step.variableId) : undefined, "A flow load", g.nodeId);
          if (!v) break;
          if (v.type === "json") {
            diagnose(g.ctx, "error", "codegen/storage-json", `"${v.name}" is a JSON variable; plain storage loads text, numbers and yes/no values.`, g.nodeId);
            break;
          }
          const n = ++g.seq;
          emit(`final stored${n} = ${prefs}.${PREFS_GETTER[v.type]}(${key});`);
          emit("if (!context.mounted) return;");
          emit(`if (stored${n} != null) {`);
          out.push(`${pad(level + 1)}${writeState(v, `stored${n}`)};`);
          emit("}");
        }
        guard = step.op !== "load"; // a load checks `context.mounted` itself
        break;
      }
      case "openUrl":
        requirePackage(g, "url");
        emit(`await launchUrl(Uri.parse(${asText(flowOperand(g, step.url, scope))}));`);
        guard = true;
        break;
      case "copy":
        g.ctx.flowImports.add(SERVICES_IMPORT);
        emit(`await Clipboard.setData(ClipboardData(text: ${asText(flowOperand(g, step.text, scope))}));`);
        guard = true;
        break;
      case "share":
        requirePackage(g, "share");
        emit(`await SharePlus.instance.share(ShareParams(text: ${asText(flowOperand(g, step.text, scope))}));`);
        guard = true;
        break;
      case "haptic":
        g.ctx.flowImports.add(SERVICES_IMPORT);
        emit(`HapticFeedback.${HAPTIC_DART[step.feedback]}();`);
        break;
      case "wait":
        emit(`await Future<void>.delayed(const Duration(milliseconds: ${step.ms}));`);
        guard = true;
        break;
      case "terminate":
        emit("return;");
        break;
    }
  }
  g.ctx.flowGen = previousGen;
  g.ctx.flowScope = previousScope;
  return { lines: out, guard };
}

/**
 * A flow as a private method of the screen/component (`_flow1(context, ref, value)`), called from the widget; inside list item
 * templates (row data is not reachable from a method) as an inline closure. State is read, not watched, while it is generated.
 */
function genFlow(flow: AnyFlow, signature: ActionSignature, ctx: Ctx, nodeId: string): ResolvedAction {
  const { steps, orphans } = flowStructure(flow);
  if (orphans.length > 0) diagnose(ctx, "info", "codegen/flow-orphans", `${orphans.length} node${orphans.length === 1 ? "" : "s"} in a flow are not connected to Start and are not exported.`, nodeId);
  const used = new Set<string>();
  const scan = (v: unknown) => {
    // A result used only inside a text (`{{out.reply}}`) must be kept too.
    if (typeof v === "string") for (const m of v.matchAll(new RegExp(OUT_PLACEHOLDER_PATTERN.source, "g"))) used.add(m[1]);
    if (Array.isArray(v)) v.forEach(scan);
    else if (typeof v === "object" && v !== null) {
      const r = v as Record<string, unknown>;
      if (r.type === "output" && typeof r.name === "string") used.add(r.name);
      Object.values(r).forEach(scan);
    }
  };
  scan(steps);
  const g: FlowGen = { ctx, nodeId, signature, used, loopDepth: 0, seq: 0 };
  const previous = ctx.readMode;
  ctx.readMode = "read";
  const body = flowSteps(g, steps, 1, new Map()).lines;
  ctx.readMode = previous;
  const text = body.join("\n");
  const usesRef = /\bref\b/.test(text);
  const usesContext = /\bcontext\b/.test(text);
  const usesValue = /\bvalue\b/.test(text) && signature !== "";
  if (usesRef) ctx.usesState = true;
  const async = flowIsAsync(steps);
  const eventParam = signature !== "" ? [signature] : [];
  if (ctx.rowScope !== null) {
    // Inline closure: row data (`_rows1[index]`) is only in scope here.
    const closure = `(${signature === "" ? "" : "value"})${async ? " async" : ""} {\n${text}\n}`;
    return { call: `(${closure})(${signature === "" ? "" : "value"})` };
  }
  ctx.flowCount += 1;
  // A named flow gives its method that name (`Login` → `_login`); unnamed ones are `_flow1`, `_flow2`…
  const given = !isLegacy(flow) && flow.name ? `_${toCamelCase(flow.name, "flow")}` : null;
  let name = given ?? `_flow${ctx.flowCount}`;
  for (let i = 2; ctx.flowNames.has(name); i += 1) name = `${given ?? `_flow${ctx.flowCount}`}${i}`;
  ctx.flowNames.add(name);
  const params = [...(usesContext ? ["BuildContext context"] : []), ...(usesRef ? ["WidgetRef ref"] : []), ...(usesValue ? eventParam : [])].join(", ");
  ctx.flowMethods.push([`${async ? "Future<void>" : "void"} ${name}(${params})${async ? " async" : ""} {`, text, "}"].join("\n"));
  const args = [...(usesContext ? ["context"] : []), ...(usesRef ? ["ref"] : []), ...(usesValue ? ["value"] : [])].join(", ");
  return { call: `${name}(${args})` };
}

/** The callback for an action, or `fallback` (an empty closure) when the widget has none. */
function actionExpr(action: Action | undefined, signature: ActionSignature, fallback: string, ctx: Ctx, nodeId: string): string {
  if (!action) return fallback;
  const resolved = resolveAction(action, signature, ctx, nodeId);
  return resolved ? (resolved.tearOff ?? `(${signature === "" ? "" : "value"}) => ${resolved.call}`) : fallback;
}

/** A string that may contain `{{field}}` placeholders: inside an item template they become `${_rows1[index]['field']}`. */
function itemString(text: string, ctx: Ctx, nodeId: string, encode = false): DartExpr {
  const scope = ctx.rowScope;
  const hasState = new RegExp(STATE_PLACEHOLDER_PATTERN.source).test(text);
  const hasOut = ctx.flowGen !== null && new RegExp(OUT_PLACEHOLDER_PATTERN.source).test(text);
  const hasField = (scope !== null || ctx.screenParams.size > 0 || ctx.flowGen !== null) && new RegExp(PLACEHOLDER_PATTERN.source).test(text);
  if (!hasState && !hasField && !hasOut) return dartString(text);
  const literal = (part: string) => (printExpr(dartString(part), 0, 0) as string).slice(1, -1);
  let out = "";
  let last = 0;
  for (const m of text.matchAll(new RegExp(`${STATE_PLACEHOLDER_PATTERN.source}|${PLACEHOLDER_PATTERN.source}|${hasOut ? OUT_PLACEHOLDER_PATTERN.source : "(?!)()"}`, "g"))) {
    out += literal(text.slice(last, m.index));
    if (m[3] !== undefined) {
      // `{{out.response}}`: the result of an earlier call or HTTP step of this flow.
      if (ctx.flowScope?.has(m[3])) out += encode ? `\${Uri.encodeComponent(${m[3]}.toString())}` : `\${${m[3]}}`;
      else {
        diagnose(ctx, "warning", "codegen/unknown-result", `{{out.${m[3]}}} is not the result of an earlier step of this flow; exported as written.`, nodeId);
        out += literal(m[0]);
      }
      last = (m.index ?? 0) + m[0].length;
      continue;
    }
    if (m[1] !== undefined && m[2] === undefined) {
      // `{{state.name}}`: the variable's current value (rebuilds the widget when it changes).
      const variable = claimVariable(ctx, variablesOf(ctx.doc).find((v) => v.name === m[1]), `{{state.${m[1]}}}`, nodeId);
      out += variable ? (encode ? `\${Uri.encodeComponent(${readState(variable, ctx.readMode, ctx)}.toString())}` : `\${${readState(variable, ctx.readMode, ctx)}}`) : literal(m[0]);
      last = (m.index ?? 0) + m[0].length;
      continue;
    }
    // `{{field}}`: group 2. `encode`: the value goes into a URL path segment, so it is percent-encoded at run time.
    const field = m[2];
    if (field === "event" && ctx.flowGen && !scope?.fields.has(field) && !ctx.screenParams.has(field)) {
      // `{{event}}`: the value of the widget's event (text typed, switch state…).
      const ev = eventOperand(ctx.flowGen);
      out += ev ? (encode ? `\${Uri.encodeComponent(${ev.expr}.toString())}` : `\${${ev.expr}}`) : literal(m[0]);
    } else if (scope?.fields.has(field)) out += encode ? `\${Uri.encodeComponent(${scope.rows}[${scope.index}]['${field}']!)}` : `\${${scope.rows}[${scope.index}]['${field}']}`;
    else if (ctx.screenParams.has(field)) {
      // A bare `$id` reads better than `${id}` unless an identifier character follows.
      const next = text[(m.index ?? 0) + m[0].length] ?? "";
      out += encode ? `\${Uri.encodeComponent(${field})}` : /[A-Za-z0-9_]/.test(next) ? `\${${field}}` : `$${field}`;
    } else if (scope !== null || ctx.screenParams.size > 0) {
      diagnose(ctx, "warning", "codegen/unknown-field", `Placeholder {{${field}}} is not a field of the list data or a parameter of this screen's route; exported as written.`, nodeId);
      out += literal(m[0]);
    } else out += literal(m[0]);
    last = (m.index ?? 0) + m[0].length;
  }
  out += literal(text.slice(last));
  return raw(`'${out}'`);
}

/** Declares the rows of a data set as a file-level constant and returns its name. */
function declareRows(data: DataSet, ctx: Ctx): string {
  const name = `_rows${ctx.dataDecls.length + 1}`;
  const rows = data.rows.map((row) => `  {${data.fields.map((f, i) => `'${f}': ${printExpr(dartString(row[i] ?? ""), 0, 0)}`).join(", ")}},`);
  ctx.dataDecls.push([`const ${name} = <Map<String, String>>[`, ...rows, "];"].join("\n"));
  return name;
}

/** `itemCount` + `itemBuilder` arguments for a list/grid with sample data (the first child is the template). */
function builderArgs(node: WidgetNode, data: DataSet, ctx: Ctx): { args: DartArg[]; wrap: (list: DartExpr) => DartExpr } | null {
  const template = node.children[0];
  if (!template) {
    diagnose(ctx, "warning", "codegen/missing-template", `${node.type} has sample data but no child to use as the item template; exported without items.`, node.id);
    return null;
  }
  if (node.children.length > 1) diagnose(ctx, "warning", "codegen/extra-template-children", `${node.type} with data repeats only its first child; the other ${node.children.length - 1} are not exported.`, node.id);
  // Rows from a JSON variable are computed inside a `Consumer` (so the list rebuilds when the variable changes);
  // otherwise the sample rows are a file-level constant.
  let rows: string;
  let wrap = (list: DartExpr): DartExpr => list;
  const source = data.source;
  const sourceVar = source ? claimVariable(ctx, getVariable(ctx.doc, source.variableId), "A list data source", node.id) : null;
  if (source && sourceVar) {
    requireJsonUtil(ctx);
    rows = `rows${ctx.dataDecls.length + ctx.rowDepth + 1}`;
    ctx.dataDecls.push(""); // keeps the numbering of the next list unique
    const keys = `const {${data.fields.map((f) => `'${f}': ${printExpr(dartString(source.keys?.[f] ?? f), 0, 0)}`).join(", ")}}`;
    const init = `final ${rows} = jsonRows(${readState(sourceVar, "watch", ctx)}, ${printExpr(dartString(source.path ?? ""), 0, 0)}, ${keys});`;
    wrap = (list) => raw(`Consumer(builder: (context, ref, _) {\n${init}\nreturn ${printExpr(list, 0, 0)};\n})`);
  } else rows = declareRows(data, ctx);
  const outer = ctx.rowScope;
  ctx.rowDepth += 1;
  const index = ctx.rowDepth === 1 ? "index" : `index${ctx.rowDepth}`;
  ctx.rowScope = { rows, index, fields: new Set(data.fields) };
  const built = genNode(template, ctx);
  ctx.rowScope = outer;
  ctx.rowDepth -= 1;
  return { args: [named("itemCount", raw(`${rows}.length`)), named("itemBuilder", raw(`(context, ${index}) => ${printExpr(built, 0, 0)}`))], wrap };
}

/** The widget, wrapped so it only shows while its `visibleWhen` condition holds (no wrapper without one). */
function genNode(node: WidgetNode, ctx: Ctx): DartExpr {
  return withVisibility(node, withEntrance(node, genTapped(node, ctx), ctx), ctx, false);
}

/** Wraps a widget in its entrance animation (inner to visibility). */
function withEntrance(node: WidgetNode, expr: DartExpr, ctx: Ctx): DartExpr {
  const animation = node.type === "Unsupported" ? undefined : node.animation;
  if (!animation || animation.preset === "none" || animation.durationMs <= 0) return expr;
  claimAnimations(ctx);
  return call("studioEntrance", [positional(expr), positional(raw(`StudioEntrance.${animation.preset}`)), positional(raw(String(animation.durationMs)))]);
}

/** Like `genNode`, for a widget in a list of children: a removable widget becomes a collection-if (`if (cond) Widget(...)`). */
function genItem(node: WidgetNode, ctx: Ctx): DartExpr {
  return withVisibility(node, withEntrance(node, genTapped(node, ctx), ctx), ctx, true);
}

/** The Dart condition of a widget's visibility or of one prop rule: variables are read with `ref.watch`, so the widget rebuilds when they change. */
function conditionExpr(c: Condition, ctx: Ctx, nodeId: string): string {
  return flowCondition({ ctx, nodeId, signature: "", used: new Set(), loopDepth: 0, seq: 0 }, c, new Map());
}

/** The Dart test of a visibility: `when` or any else-if branch. */
function visibilityExpr(vis: { when: Condition; elseIf?: readonly Condition[] } | undefined, ctx: Ctx, nodeId: string): string {
  if (!vis) return "true";
  const tests = [vis.when, ...(vis.elseIf ?? [])].map((c) => conditionExpr(c, ctx, nodeId));
  return tests.length === 1 ? tests[0] : tests.map((t) => `(${t})`).join(" || ");
}

function withVisibility(node: WidgetNode, expr: DartExpr, ctx: Ctx, inList: boolean): DartExpr {
  const vis = node.visibleWhen;
  const responsive = responsiveVisibleExpr(node, ctx);
  if (!vis && !responsive) return expr;
  let test = visibilityExpr(vis, ctx, node.id);
  if (responsive) test = test === "true" ? responsive : `(${test}) && (${responsive})`;
  if (vis?.else === "keepSpace") {
    if (!canKeepSpace(node)) {
      diagnose(ctx, "warning", "codegen/visibility-parent-data", `${node.type} must stay a direct child of its parent, so it is removed (not kept as space) while hidden.`, node.id);
      return inList ? ifItem(test, expr) : ternary(test, expr, call("SizedBox.shrink"));
    }
    return call("Visibility", [named("visible", raw(test)), named("maintainState", raw("true")), named("maintainAnimation", raw("true")), named("maintainSize", raw("true")), named("child", expr)]);
  }
  return inList ? ifItem(test, expr) : ternary(test, expr, call("SizedBox.shrink"));
}

/** Widgets that can run an action when tapped (`onTap`): exported inside a `GestureDetector`. */
/**
 * The widget with its conditional values (`propRules`). Every ruled value is generated the same way: the widget is generated once as
 * it is and once per rule with that rule's value in place, and the differences become `when ? value : ... : default` at the exact
 * argument they touch (see `rules.ts`). This works for any property, at any depth, set or not.
 */
function genTapped(node: WidgetNode, ctx: Ctx): DartExpr {
  if (node.type === "Unsupported") return genTappedPlain(node, ctx);
  return withResponsive(node, (bpOverrides) => {
    if (!node.propRules) {
      const paths = Object.keys(bpOverrides);
      if (paths.length === 0) return genTappedPlain(node, ctx);
      let container = ruleContainerOf(node);
      for (const [path, value] of Object.entries(bpOverrides)) container = setPathValue(container, path, structuredClone(value));
      return genTappedPlain(withRuleContainer(node, container), ctx);
    }
    return ruledExpr(ctx, node.id, node.propRules, (overrides) => {
      const paths = Object.keys(overrides);
      if (paths.length === 0 && Object.keys(bpOverrides).length === 0) return genTappedPlain(node, ctx);
      // A ruled path is not also a component parameter in the variant: the rule's value is the one to show.
      const bindings = ctx.bindings;
      if (bindings) ctx.bindings = new Map([...bindings].filter(([k]) => !paths.some((path) => k === bindKey(node.id, path))));
      try {
        let container = ruleContainerOf(node);
        for (const [path, value] of Object.entries({ ...bpOverrides, ...overrides })) container = setPathValue(container, path, structuredClone(value));
        return genTappedPlain(withRuleContainer(node, container), ctx);
      } finally {
        ctx.bindings = bindings;
      }
    }, node.propElse);
  }, ctx);
}

/** The widget with its responsive breakpoints: generated as it is (mobile) and once per breakpoint with its overrides, then
 * merged into `breakpoint ? tabletValue : mobileValue` chains at the exact arguments (see `ruledExpr`). */
function withResponsive(node: WidgetNode, make: (overrides: Record<string, unknown>) => DartExpr, ctx: Ctx): DartExpr {
  const config = node.responsive;
  const entries = (["tablet", "desktop"] as const).filter((bp) => config?.[bp] && Object.keys(config[bp] ?? {}).length > 0);
  if (entries.length === 0) return make({});
  claimResponsive(ctx);
  const before = genState(ctx);
  const base = make({});
  const kept = { diagnostics: ctx.diagnostics.slice(before.diagnostics), methods: ctx.flowMethods.slice(before.methods), data: ctx.dataDecls.slice(before.data), flowCount: ctx.flowCount, flowNames: new Set(ctx.flowNames) };
  const variants: Variant[] = [];
  for (const bp of entries) {
    rewindGen(ctx, before);
    const overrides = (config?.[bp] ?? {}) as Record<string, unknown>;
    variants.push({ group: `\u0000breakpoint.${bp}`, test: breakpointTest(bp), expr: make(overrides) });
  }
  rewindGen(ctx, before);
  ctx.diagnostics.push(...kept.diagnostics);
  ctx.flowMethods.push(...kept.methods);
  ctx.dataDecls.push(...kept.data);
  ctx.flowCount = kept.flowCount;
  ctx.flowNames = kept.flowNames;
  return mergeVariants(base, variants);
}

/** The Dart test of a responsive visibility: visible on every breakpoint not listed in `hiddenOn`. */
function responsiveVisibleExpr(node: WidgetNode, ctx: Ctx): string | null {
  const hidden = node.type === "Unsupported" ? undefined : node.responsive?.hiddenOn;
  if (!hidden || hidden.length === 0) return null;
  claimResponsive(ctx);
  const tests = hidden.map((bp) => `studioBreakpointOf(context) != StudioBreakpoint.${bp === "tablet" ? "tablet" : bp === "desktop" ? "desktop" : "mobile"}`);
  return tests.length === 1 ? tests[0] : tests.map((t) => `(${t})`).join(" && ");
}

type GenState = { diagnostics: number; methods: number; flowCount: number; flowNames: Set<string>; data: number };
const genState = (ctx: Ctx): GenState => ({ diagnostics: ctx.diagnostics.length, methods: ctx.flowMethods.length, flowCount: ctx.flowCount, flowNames: new Set(ctx.flowNames), data: ctx.dataDecls.length });
const rewindGen = (ctx: Ctx, s: GenState): void => {
  ctx.diagnostics.length = s.diagnostics;
  ctx.flowMethods.length = s.methods;
  ctx.flowCount = s.flowCount;
  ctx.flowNames = new Set(s.flowNames);
  ctx.dataDecls.length = s.data;
};

/**
 * Generates `make` once without rules and once per rule with its value, then merges the results: where a rule changes an argument the
 * argument becomes `condition ? ruleValue : otherwise`. The extra generations leave no trace (flow methods, sample rows and diagnostics
 * are rewound), so names stay the same in every variant and only the ruled value differs.
 */
function ruledExpr(ctx: Ctx, nodeId: string, rules: PropRules | undefined, make: (overrides: Record<string, unknown>) => DartExpr, elseValues?: Record<string, { value: unknown }>): DartExpr {
  const entries = Object.entries(rules ?? {}).filter(([, list]) => list.length > 0);
  const elseEntries = Object.entries(elseValues ?? {});
  if (entries.length === 0 && elseEntries.length === 0) return make({});
  const tests = new Map(entries.map(([path, list]) => [path, list.map((r) => conditionExpr(r.when, ctx, nodeId))]));
  const before = genState(ctx);
  // The fallback is the property's own value with every explicit `else` already applied.
  const base = make(Object.fromEntries(elseEntries.map(([path, entry]) => [path, entry.value])));
  const kept = { diagnostics: ctx.diagnostics.slice(before.diagnostics), methods: ctx.flowMethods.slice(before.methods), data: ctx.dataDecls.slice(before.data), flowCount: ctx.flowCount, flowNames: new Set(ctx.flowNames) };
  const variants: Variant[] = [];
  for (const [path, list] of entries) {
    for (const [i, rule] of list.entries()) {
      rewindGen(ctx, before);
      variants.push({ group: path, test: tests.get(path)?.[i] ?? "false", expr: make({ [path]: rule.value }) });
    }
  }
  rewindGen(ctx, before);
  ctx.diagnostics.push(...kept.diagnostics);
  ctx.flowMethods.push(...kept.methods);
  ctx.dataDecls.push(...kept.data);
  ctx.flowCount = kept.flowCount;
  ctx.flowNames = kept.flowNames;
  return mergeVariants(base, variants);
}

function genTappedPlain(node: WidgetNode, ctx: Ctx): DartExpr {
  const expr = genNodeBase(node, ctx);
  if (node.type !== "Text" && node.type !== "Icon" && node.type !== "Container" && node.type !== "Image" && node.type !== "Card") return expr;
  if (!node.props.onTap) return expr;
  const own = actionExpr(node.props.onTap, "", "null", ctx, node.id);
  const param = ctx.bindings?.get(bindKey(node.id, "onTap")); // exposed as a component parameter
  const handler = param ? (own === "null" ? param : `${param} ?? (${own})`) : own;
  return handler === "null" ? expr : call("GestureDetector", [named("onTap", raw(handler)), named("child", expr)]);
}

function genNodeBase(node: WidgetNode, ctx: Ctx): DartExpr {
  const paramOf = (path: string): string | undefined => ctx.bindings?.get(bindKey(node.id, path));
  /** The component parameter a prop is bound to, if any (conditional values are merged afterwards, see `genTapped`). */
  const bind: Bind = (path) => paramOf(path);
  /** Whether the prop is replaced by a parameter (so it must be emitted even when its default would be omitted). */
  const isBound = (path: string): boolean => paramOf(path) !== undefined;
  /** The bound expression when `path` is a component parameter, else the literal expression. */
  const v = (path: string, make: () => DartExpr): DartExpr => {
    const name = bind(path, make);
    return name ? raw(name) : make();
  };
  /** A boolean as Dart source: a literal, or the bound parameter / rule chain. */
  const flag = (path: string, value: boolean): string => bind(path, () => raw(String(value))) ?? String(value);
  const handler = (path: string, value: boolean, closure: string): DartExpr => {
    const name = bind(path, () => raw(String(value)));
    return raw(name ? `${/\s\?\s/.test(name) ? `(${name})` : name} ? ${closure} : null` : value ? closure : "null");
  };
  /** The Dart callback for an action, or `fallback` (an empty closure) when the widget has none. */
  /** `path` is the action property: when the component exposes it as a parameter, the parameter (or the default action) is used. */
  const act = (path: string, action: Action | undefined, signature: ActionSignature, fallback: string): string => {
    const own = actionExpr(action, signature, fallback, ctx, node.id);
    const param = bind(path);
    return param ? (own === "null" || own === fallback ? param : `${param} ?? (${own})`) : own;
  };
  /** The variable a form widget is bound to (`valueVariable`), or `null`. */
  const bound = (id: string | undefined): StateVariable | null => (id ? claimVariable(ctx, getVariable(ctx.doc, id), `${node.type} binding`, node.id) : null);
  /** Callback of a bound widget: writes the new value to the variable, then runs the widget's own action and component parameter. */
  const boundHandler = (path: string, action: Action | undefined, signature: ActionSignature, write: string): string => {
    const resolved = action ? resolveAction(action, signature, ctx, node.id) : null;
    const param = bind(path);
    return `(value) { ${[`${write};`, resolved ? `${resolved.call};` : "", param ? `${param}?.call(value);` : ""].filter(Boolean).join(" ")} }`;
  };

  switch (node.type) {
    case "Text": {
      const p = node.props;
      const args: DartArg[] = [positional(v("text", () => itemString(p.text, ctx, node.id)))];
      const style = textStyleExpr(p.style, ctx, node.id, bind);
      if (style) args.push(named("style", style));
      if (p.textAlign) args.push(named("textAlign", dartEnum("TextAlign", p.textAlign, TEXT_ALIGN)));
      if (p.maxLines !== undefined) args.push(named("maxLines", v("maxLines", () => dartNumber(p.maxLines as number))));
      if (p.overflow) args.push(named("overflow", dartEnum("TextOverflow", p.overflow, TEXT_OVERFLOW)));
      if (p.softWrap !== undefined) args.push(named("softWrap", raw(flag("softWrap", p.softWrap))));
      if (p.semanticsLabel !== undefined) args.push(named("semanticsLabel", v("semanticsLabel", () => dartString(p.semanticsLabel as string))));
      return call("Text", args);
    }
    case "Icon": {
      const p = node.props;
      const args: DartArg[] = [positional(dartIcon(p.icon))];
      if (p.size !== undefined) args.push(named("size", v("size", () => dartNumber(p.size as number))));
      if (p.color) args.push(named("color", v("color", () => colorExpr(p.color as ColorValue, ctx, node.id))));
      if (p.semanticLabel !== undefined) args.push(named("semanticLabel", v("semanticLabel", () => dartString(p.semanticLabel as string))));
      return call("Icon", args);
    }
    case "Button": {
      const p = node.props;
      const cls = BUTTON_CLASS[p.variant];
      const style: DartArg[] = [];
      if (p.backgroundColor) style.push(named("backgroundColor", v("backgroundColor", () => colorExpr(p.backgroundColor as ColorValue, ctx, node.id))));
      if (p.foregroundColor) style.push(named("foregroundColor", v("foregroundColor", () => colorExpr(p.foregroundColor as ColorValue, ctx, node.id))));
      if (p.elevation !== undefined) style.push(named("elevation", v("elevation", () => dartNumber(p.elevation as number))));
      if (p.padding) style.push(named("padding", v("padding", () => dartEdgeInsets(p.padding as NonNullable<typeof p.padding>))));
      if (p.minWidth !== undefined || p.minHeight !== undefined) {
        const w = p.minWidth === undefined ? raw("64") : v("minWidth", () => dartDimension(p.minWidth as NonNullable<typeof p.minWidth>));
        const h = p.minHeight === undefined ? raw("40") : v("minHeight", () => dartDimension(p.minHeight as NonNullable<typeof p.minHeight>));
        style.push(named("minimumSize", call("Size", [positional(w), positional(h)])));
      }
      if (p.fontSize !== undefined || p.fontWeight !== undefined) {
        const t: DartArg[] = [];
        if (p.fontSize !== undefined) t.push(named("fontSize", v("fontSize", () => dartNumber(p.fontSize as number))));
        if (p.fontWeight !== undefined) t.push(named("fontWeight", raw(`FontWeight.w${p.fontWeight}`)));
        style.push(named("textStyle", call("TextStyle", t)));
      }
      if (p.side) style.push(named("side", call("BorderSide", [named("color", colorExpr(p.side.color, ctx, node.id)), named("width", dartNumber(p.side.width))])));
      if (p.borderRadius !== undefined) {
        style.push(named("shape", call("RoundedRectangleBorder", [named("borderRadius", call("BorderRadius.circular", [positional(v("borderRadius", () => dartNumber(p.borderRadius as number)))]))])));
      }
      const label = call("Text", [positional(v("label", () => itemString(p.label, ctx, node.id)))]);
      const args: DartArg[] = [named("onPressed", handler("enabled", p.enabled, act("onPressed", p.onPressed, "", "() {}")))];
      if (style.length) args.push(named("style", call(`${cls}.styleFrom`, style)));
      if (p.icon) {
        args.push(named("icon", iconExpr(p.icon, ctx, node.id, { color: p.iconColor, size: p.iconSize })), named("label", label));
        return call(`${cls}.icon`, args);
      }
      args.push(named("child", label));
      return call(cls, args);
    }
    case "Container": {
      const p = node.props;
      const args: DartArg[] = [];
      if (p.width !== undefined) args.push(named("width", v("width", () => dartDimension(p.width as NonNullable<typeof p.width>))));
      if (p.height !== undefined) args.push(named("height", v("height", () => dartDimension(p.height as NonNullable<typeof p.height>))));
      if (p.constraints) {
        const c: DartArg[] = [];
        for (const key of ["minWidth", "maxWidth", "minHeight", "maxHeight"] as const) {
          const value = p.constraints[key];
          if (value !== undefined) c.push(named(key, v(`constraints.${key}`, () => dartDimension(value))));
        }
        if (c.length) args.push(named("constraints", call("BoxConstraints", c)));
      }
      if (p.margin) args.push(named("margin", v("margin", () => dartEdgeInsets(p.margin as NonNullable<typeof p.margin>))));
      if (p.padding) args.push(named("padding", v("padding", () => dartEdgeInsets(p.padding as NonNullable<typeof p.padding>))));
      if (p.alignment) args.push(named("alignment", dartAlignment(p.alignment)));
      const deco = p.decoration ? genDecoration(p.decoration, ctx, node, bind) : null;
      if (deco) args.push(named("decoration", deco));
      if (p.clipBehavior && p.clipBehavior !== "none") args.push(named("clipBehavior", dartEnum("Clip", p.clipBehavior, CLIP)));
      args.push(...childArg(node, ctx));
      return call("Container", args);
    }
    case "Row":
    case "Column": {
      const p = node.props;
      const args: DartArg[] = [];
      if (p.mainAxisAlignment !== "start") args.push(named("mainAxisAlignment", dartEnum("MainAxisAlignment", p.mainAxisAlignment, MAIN_AXIS)));
      if (p.crossAxisAlignment !== "center") args.push(named("crossAxisAlignment", dartEnum("CrossAxisAlignment", p.crossAxisAlignment, CROSS_AXIS)));
      if (p.mainAxisSize !== "max") args.push(named("mainAxisSize", dartEnum("MainAxisSize", p.mainAxisSize, MAIN_AXIS_SIZE)));
      const spacingBound = isBound("spacing");
      const useParam = ctx.options.spacing === "parameter";
      if ((p.spacing > 0 || spacingBound) && useParam) args.push(named("spacing", v("spacing", () => dartNumber(p.spacing))));
      const gap =
        !useParam && (p.spacing > 0 || spacingBound)
          ? call("SizedBox", [named(node.type === "Row" ? "width" : "height", v("spacing", () => dartNumber(p.spacing)))])
          : null;
      args.push(...childrenArg(node, ctx, gap));
      return call(node.type, args);
    }
    case "Padding":
      return call("Padding", [named("padding", v("padding", () => dartEdgeInsets(node.props.padding))), ...childArg(node, ctx)]);
    case "SizedBox": {
      const args: DartArg[] = [];
      const { width, height } = node.props;
      if (width !== undefined) args.push(named("width", v("width", () => dartDimension(width))));
      if (height !== undefined) args.push(named("height", v("height", () => dartDimension(height))));
      args.push(...childArg(node, ctx));
      return call("SizedBox", args);
    }
    case "Center": {
      const { widthFactor, heightFactor } = node.props;
      const args: DartArg[] = [];
      if (widthFactor !== undefined) args.push(named("widthFactor", v("widthFactor", () => dartNumber(widthFactor))));
      if (heightFactor !== undefined) args.push(named("heightFactor", v("heightFactor", () => dartNumber(heightFactor))));
      return call("Center", [...args, ...childArg(node, ctx)]);
    }
    case "Align": {
      const { widthFactor, heightFactor } = node.props;
      const args: DartArg[] = [named("alignment", dartAlignment(node.props.alignment))];
      if (widthFactor !== undefined) args.push(named("widthFactor", v("widthFactor", () => dartNumber(widthFactor))));
      if (heightFactor !== undefined) args.push(named("heightFactor", v("heightFactor", () => dartNumber(heightFactor))));
      return call("Align", [...args, ...childArg(node, ctx)]);
    }
    case "Stack": {
      const args: DartArg[] = [];
      if (node.props.alignment !== "topLeft") args.push(named("alignment", dartAlignment(node.props.alignment)));
      if (node.props.fit === "expand") args.push(named("fit", raw("StackFit.expand")));
      if (node.props.clipBehavior) args.push(named("clipBehavior", dartEnum("Clip", node.props.clipBehavior, CLIP)));
      args.push(...childrenArg(node, ctx));
      return call("Stack", args);
    }
    case "Positioned": {
      const p = node.props;
      const args: DartArg[] = [];
      for (const key of ["left", "top", "right", "bottom", "width", "height"] as const) {
        const value = p[key];
        if (value !== undefined) args.push(named(key, v(key, () => dartNumber(value))));
      }
      return call("Positioned", [...args, ...childArg(node, ctx)]);
    }
    case "Expanded": {
      const flex = node.props.flex;
      return call("Expanded", [...(flex !== 1 || isBound("flex") ? [named("flex", v("flex", () => dartNumber(flex)))] : []), ...childArg(node, ctx)]);
    }
    case "Flexible": {
      const args: DartArg[] = [];
      if (node.props.flex !== 1 || isBound("flex")) args.push(named("flex", v("flex", () => dartNumber(node.props.flex))));
      if (node.props.fit === "tight") args.push(named("fit", raw("FlexFit.tight")));
      return call("Flexible", [...args, ...childArg(node, ctx)]);
    }
    case "Spacer":
      return call("Spacer", node.props.flex !== 1 || isBound("flex") ? [named("flex", v("flex", () => dartNumber(node.props.flex)))] : []);
    case "Image": {
      const p = node.props;
      const args: DartArg[] = [];
      let ctor: "Image.asset" | "Image.network" | "Image.memory" | null = null;
      if (p.asset && ctx.options.previewAssets[p.asset]) {
        // Preview: the bytes travel inside the source (DartPad has no assets folder).
        ctor = "Image.memory";
        ctx.usesConvert = true;
        args.push(positional(raw(`base64Decode('${ctx.options.previewAssets[p.asset]}')`)));
      } else if (p.asset && Object.keys(ctx.options.previewAssets).length > 0) {
        // Preview without the bytes of this asset: a placeholder is more honest than a failing Image.asset.
      } else if (p.asset) {
        const path = ctx.assetPaths.get(p.asset);
        if (path) {
          ctor = "Image.asset";
          ctx.assetsUsed.add(p.asset);
          args.push(positional(dartString(path)));
        } else {
          diagnose(ctx, "error", "codegen/missing-asset", `Image references asset "${p.asset}", which does not exist; exported as a Placeholder.`, node.id);
        }
      } else if (p.url) {
        ctor = "Image.network";
        args.push(positional(itemString(p.url, ctx, node.id)));
      } else {
        diagnose(ctx, "warning", "codegen/image-no-source", "Image has no asset or URL yet; exported as a Placeholder.", node.id);
      }
      const size = (key: "width" | "height") => {
        const d = p[key];
        return d === undefined ? [] : [named(key, v(key, () => dartDimension(d)))];
      };
      if (!ctor) {
        const fallback: DartArg[] = [];
        if (typeof p.width === "number") fallback.push(named("fallbackWidth", dartNumber(p.width)));
        if (typeof p.height === "number") fallback.push(named("fallbackHeight", dartNumber(p.height)));
        return call("Placeholder", fallback);
      }
      args.push(...size("width"), ...size("height"));
      args.push(named("fit", dartEnum("BoxFit", p.fit, BOX_FITS)));
      if (p.semanticLabel) args.push(named("semanticLabel", dartString(p.semanticLabel)));
      const image = call(ctor, args);
      return p.borderRadius === undefined ? image : call("ClipRRect", [named("borderRadius", dartRadius(p.borderRadius)), named("child", image)]);
    }
    case "Progress": {
      const p = node.props;
      const args: DartArg[] = [];
      if (p.value !== undefined) args.push(named("value", v("value", () => dartNumber(p.value as number))));
      if (p.color) args.push(named("color", v("color", () => colorExpr(p.color as ColorValue, ctx, node.id))));
      if (p.backgroundColor) args.push(named("backgroundColor", v("backgroundColor", () => colorExpr(p.backgroundColor as ColorValue, ctx, node.id))));
      return call("CircularProgressIndicator", args);
    }
    case "Badge": {
      const p = node.props;
      const label = call("Text", [positional(v("label", () => dartString(p.label)))]);
      const args: DartArg[] = [named("label", label)];
      if (p.color) args.push(named("backgroundColor", v("color", () => colorExpr(p.color as ColorValue, ctx, node.id))));
      if (p.textColor) args.push(named("labelStyle", call("TextStyle", [named("color", colorExpr(p.textColor as ColorValue, ctx, node.id))])));
      return call("Badge", args);
    }
    case "Chip": {
      const p = node.props;
      const args: DartArg[] = [named("label", call("Text", [positional(v("label", () => dartString(p.label)))]))];
      if (p.selected) args.push(named("selected", raw("true")));
      const tap = p.onTap ? act("onTap", p.onTap, "", "null") : "";
      if (tap && tap !== "null") args.push(named("onPressed", raw(tap)));
      return call("Chip", args);
    }
    case "Tooltip": {
      const p = node.props;
      return call("Tooltip", [named("message", v("message", () => dartString(p.message))), named("child", call("Text", [positional(v("text", () => dartString(p.text)))]))]);
    }
    case "ExpansionTile": {
      const p = node.props;
      const args: DartArg[] = [named("title", call("Text", [positional(v("title", () => dartString(p.title)))]))];
      if (p.initiallyExpanded) args.push(named("initiallyExpanded", raw("true")));
      return call("ExpansionTile", [...args, ...childrenArg(node, ctx)]);
    }
    case "SearchBar": {
      const p = node.props;
      const args: DartArg[] = [named("hintText", v("hintText", () => dartString(p.hintText)))];
      if (!p.enabled) args.push(named("enabled", raw("false")));
      return call("SearchBar", args);
    }
    case "PageView": {
      const p = node.props;
      return call("PageView", [...(p.scrollDirection === "vertical" ? [named("scrollDirection", raw("Axis.vertical"))] : []), ...(p.pageSnapping === false ? [named("pageSnapping", raw("false"))] : []), ...childrenArg(node, ctx)]);
    }
    case "TabBar": {
      const p = node.props;
      const tabs = (p.tabs as string[]).map((t) => call("Tab", [named("text", dartString(t))]));
      const tabBarArgs = `tabs: [${tabs.map((t) => printExpr(t, 0, 0)).join(", ")}]${p.scrollable ? ", isScrollable: true" : ""}`;
      return call("DefaultTabController", [
        named("length", raw(String((p.tabs as string[]).length))),
        named("child", call("Column", [named("children", raw(`[TabBar(${tabBarArgs}), Expanded(child: TabBarView(children: [${node.children.map((child) => printExpr(genNode(child, ctx), 0, 0)).join(", ")}]))]`))])),
      ]);
    }
    case "WebView": {
      const p = node.props;
      ctx.flowPackages.add("webview_flutter");
      ctx.flowImports.add("import 'package:webview_flutter/webview_flutter.dart';");
      return call("WebViewWidget", [named("controller", raw(`WebViewController()..loadRequest(Uri.parse(${printExpr(dartString(p.url), 0, 0)}))..setJavaScriptMode(JavaScriptMode.${p.javascriptMode === "disabled" ? "disabled" : "unrestricted"})`))]);
    }
    case "VideoPlayer": {
      const p = node.props;
      ctx.flowPackages.add("video_player");
      ctx.flowImports.add("import 'package:video_player/video_player.dart';");
      const controller = `VideoPlayerController.networkUrl(Uri.parse(${printExpr(dartString(p.url), 0, 0)}))`;
      return call("VideoPlayer", [positional(raw(`${controller}${p.looping ? "..setLooping(true)" : ""}`))]);
    }
    case "Divider": {
      const p = node.props;
      const args: DartArg[] = [];
      if (p.height !== undefined) args.push(named("height", v("height", () => dartNumber(p.height as number))));
      if (p.thickness !== undefined) args.push(named("thickness", v("thickness", () => dartNumber(p.thickness as number))));
      if (p.indent !== undefined) args.push(named("indent", v("indent", () => dartNumber(p.indent as number))));
      if (p.endIndent !== undefined) args.push(named("endIndent", v("endIndent", () => dartNumber(p.endIndent as number))));
      if (p.color) args.push(named("color", v("color", () => colorExpr(p.color as ColorValue, ctx, node.id))));
      return call("Divider", args);
    }
    case "IconButton": {
      const p = node.props;
      const args: DartArg[] = [named("onPressed", handler("enabled", p.enabled, act("onPressed", p.onPressed, "", "() {}"))), named("icon", call("Icon", [positional(dartIcon(p.icon))]))];
      if (p.size !== undefined) args.push(named("iconSize", v("size", () => dartNumber(p.size as number))));
      if (p.color) args.push(named("color", v("color", () => colorExpr(p.color as ColorValue, ctx, node.id))));
      if (p.tooltip !== undefined) args.push(named("tooltip", v("tooltip", () => dartString(p.tooltip as string))));
      return call(ICON_BUTTON_CTOR[p.variant], args);
    }
    case "TextField": {
      const p = node.props;
      const d: DartArg[] = [];
      if (p.labelText !== undefined) d.push(named("labelText", v("labelText", () => dartString(p.labelText as string))));
      if (p.hintText !== undefined) d.push(named("hintText", v("hintText", () => dartString(p.hintText as string))));
      if (p.helperText !== undefined) d.push(named("helperText", v("helperText", () => dartString(p.helperText as string))));
      if (p.errorText !== undefined) d.push(named("errorText", v("errorText", () => dartString(p.errorText as string))));
      const labelStyle = textStyleExpr(p.labelStyle, ctx, node.id);
      if (labelStyle) d.push(named("labelStyle", labelStyle));
      const hintStyle = textStyleExpr(p.hintStyle, ctx, node.id);
      if (hintStyle) d.push(named("hintStyle", hintStyle));
      const slotted = (key: string) => builtinSlotBlock(node, key)?.children[0];
      const prefixWidget = slotted("prefix");
      const suffixWidget = slotted("suffix");
      if (prefixWidget) d.push(named("prefixIcon", genNode(prefixWidget, ctx)));
      else if (p.prefixIcon) d.push(named("prefixIcon", iconExpr(p.prefixIcon, ctx, node.id, { color: p.prefixIconColor, size: p.prefixIconSize })));
      if (suffixWidget) d.push(named("suffixIcon", genNode(suffixWidget, ctx)));
      else if (p.suffixIcon) d.push(named("suffixIcon", iconExpr(p.suffixIcon, ctx, node.id, { color: p.suffixIconColor, size: p.suffixIconSize })));
      if (p.border === "outline") d.push(named("border", call("OutlineInputBorder")));
      if (p.border === "none") d.push(named("border", raw("InputBorder.none")));
      if (p.filled) d.push(named("filled", raw("true")));
      if (p.fillColor) d.push(named("fillColor", v("fillColor", () => colorExpr(p.fillColor as ColorValue, ctx, node.id))));
      const variable = bound(p.valueVariable);
      if (!variable && p.onChanged?.type === "flow") warnSharedEventWriter(ctx, node.id, p.onChanged);
      const args: DartArg[] = [];
      const rules = p.validation && (p.validation.required || p.validation.minLength || p.validation.email) ? p.validation : undefined;
      // A bound field follows its variable through a controller (`SyncedText`), so a flow that sets or clears the variable
      // also changes the text shown. A field with validation rules is a `TextFormField` (works inside a `Form`).
      if (variable) args.push(named("controller", raw("controller")));
      if (rules) {
        args.push(named("autovalidateMode", raw("AutovalidateMode.onUserInteraction")));
        args.push(named("validator", raw(validatorExpr(rules))));
      }
      const typedStyle = textStyleExpr(p.textStyle, ctx, node.id);
      if (typedStyle) args.push(named("style", typedStyle));
      if (d.length) args.push(named("decoration", call("InputDecoration", d)));
      if (p.obscureText || isBound("obscureText")) args.push(named("obscureText", raw(flag("obscureText", p.obscureText))));
      if (!p.enabled || isBound("enabled")) args.push(named("enabled", raw(flag("enabled", p.enabled))));
      if (p.keyboardType) args.push(named("keyboardType", raw(KEYBOARD_TYPE_DART[p.keyboardType])));
      if (p.minLines !== undefined) args.push(named("minLines", v("minLines", () => dartNumber(p.minLines as number))));
      if (p.maxLines !== undefined) args.push(named("maxLines", v("maxLines", () => dartNumber(p.maxLines as number))));
      if (p.textAlign) args.push(named("textAlign", dartEnum("TextAlign", p.textAlign, TEXT_FIELD_ALIGN)));
      if (variable) args.push(named("onChanged", raw(boundHandler("onChanged", p.onChanged, "String value", writeState(variable, "value")))));
      else if (p.onChanged) args.push(named("onChanged", raw(act("onChanged", p.onChanged, "String value", "null"))));
      if (p.onSubmitted) args.push(named(variable || rules ? "onFieldSubmitted" : "onSubmitted", raw(act("onSubmitted", p.onSubmitted, "String value", "null"))));
      const field = call(variable || rules ? "TextFormField" : "TextField", args);
      if (!variable) return field;
      requireSyncedText(ctx);
      return call("SyncedText", [named("value", raw(readState(variable, "watch", ctx))), named("builder", raw(`(controller) => ${printExpr(field, 0, 0)}`))]);
    }
    case "Checkbox": {
      const p = node.props;
      const variable = bound(p.valueVariable);
      const args: DartArg[] = variable
        ? [named("value", raw(readState(variable, "watch", ctx))), named("onChanged", handler("enabled", p.enabled, boundHandler("onChanged", p.onChanged, "bool? value", writeState(variable, "value ?? false"))))]
        : [named("value", raw(flag("value", p.value))), named("onChanged", handler("enabled", p.enabled, act("onChanged", p.onChanged, "bool? value", "(value) {}")))];
      if (p.activeColor) args.push(named("activeColor", v("activeColor", () => colorExpr(p.activeColor as ColorValue, ctx, node.id))));
      return call("Checkbox", args);
    }
    case "Switch": {
      const p = node.props;
      const variable = bound(p.valueVariable);
      const args: DartArg[] = variable
        ? [named("value", raw(readState(variable, "watch", ctx))), named("onChanged", handler("enabled", p.enabled, boundHandler("onChanged", p.onChanged, "bool? value", writeState(variable, "value"))))]
        : [named("value", raw(flag("value", p.value))), named("onChanged", handler("enabled", p.enabled, act("onChanged", p.onChanged, "bool? value", "(value) {}")))];
      if (p.activeColor) args.push(named("activeTrackColor", v("activeColor", () => colorExpr(p.activeColor as ColorValue, ctx, node.id))));
      return call("Switch", args);
    }
    case "ListTile": {
      const p = node.props;
      const args: DartArg[] = [];
      const iconOf = (name: string) => iconExpr(name, ctx, node.id, { color: p.iconColor });
      const leadingWidget = builtinSlotBlock(node, "leading")?.children[0];
      const trailingWidget = builtinSlotBlock(node, "trailing")?.children[0];
      if (leadingWidget) args.push(named("leading", genNode(leadingWidget, ctx)));
      else if (p.leadingIcon) args.push(named("leading", iconOf(p.leadingIcon)));
      args.push(named("title", call("Text", [positional(v("title", () => itemString(p.title, ctx, node.id)))])));
      if (p.subtitle !== undefined) args.push(named("subtitle", call("Text", [positional(v("subtitle", () => itemString(p.subtitle as string, ctx, node.id)))])));
      if (trailingWidget) args.push(named("trailing", genNode(trailingWidget, ctx)));
      else if (p.trailingIcon) args.push(named("trailing", iconOf(p.trailingIcon)));
      if (p.dense) args.push(named("dense", raw("true")));
      if (!p.enabled || isBound("enabled")) args.push(named("enabled", raw(flag("enabled", p.enabled))));
      if (p.onTap) args.push(named("onTap", raw(act("onTap", p.onTap, "", "null"))));
      return call("ListTile", args);
    }
    case "Slider": {
      const p = node.props;
      const variable = bound(p.valueVariable);
      if (variable && (Number(variable.initial) < p.min || Number(variable.initial) > p.max)) {
        diagnose(ctx, "warning", "codegen/state-range", `"${variable.name}" starts at ${variable.initial}, outside the slider's ${p.min}..${p.max}; the slider shows it clamped.`, node.id);
      }
      const range = (key: "min" | "max", value: number) => printExpr(v(key, () => dartNumber(value)), 0, 0);
      const args: DartArg[] = [named("value", variable ? raw(`${readState(variable, "watch", ctx)}.clamp(${range("min", p.min)}, ${range("max", p.max)}).toDouble()`) : v("value", () => dartNumber(p.value)))];
      args.push(named("onChanged", handler("enabled", p.enabled, variable ? boundHandler("onChanged", p.onChanged, "double value", writeState(variable, "value")) : act("onChanged", p.onChanged, "double value", "(value) {}"))));
      if (p.min !== 0) args.push(named("min", v("min", () => dartNumber(p.min))));
      if (p.max !== 1) args.push(named("max", v("max", () => dartNumber(p.max))));
      if (p.divisions !== undefined) args.push(named("divisions", dartNumber(p.divisions)));
      if (p.activeColor) args.push(named("activeColor", v("activeColor", () => colorExpr(p.activeColor as ColorValue, ctx, node.id))));
      return call("Slider", args);
    }
    case "RadioGroup": {
      const p = node.props;
      ctx.needsFlutter = Math.max(ctx.needsFlutter, 3.32);
      const tiles = p.options.map((option) => {
        const t: DartArg[] = [named("value", dartString(option)), named("title", call("Text", [positional(v("options", () => itemString(option, ctx, node.id)))]))];
        if (p.activeColor) t.push(named("activeColor", v("activeColor", () => colorExpr(p.activeColor as ColorValue, ctx, node.id))));
        if (!p.enabled || isBound("enabled")) t.push(named("enabled", raw(flag("enabled", p.enabled))));
        return call("RadioListTile<String>", t);
      });
      const variable = bound(p.valueVariable);
      const optionList = `<String>[${p.options.map((o) => printExpr(dartString(o), 0, 0)).join(", ")}]`;
      if (variable && (Number(variable.initial) < 0 || Number(variable.initial) >= p.options.length)) {
        diagnose(ctx, "warning", "codegen/state-range", `"${variable.name}" starts at ${variable.initial}, which is not an option of this RadioGroup (0..${p.options.length - 1}); no option is selected.`, node.id);
      }
      const args: DartArg[] = [
        named("groupValue", variable ? raw(`${optionList}.elementAtOrNull(${readState(variable, "watch", ctx)})`) : dartString(p.options[p.selected])),
        named("onChanged", raw(variable ? boundHandler("onChanged", p.onChanged, "String? value", `if (value != null) ${writeState(variable, `${optionList}.indexOf(value)`)}`) : act("onChanged", p.onChanged, "String? value", "(value) {}"))),
        named("child", call("Column", [named("children", list(tiles))])),
      ];
      return call("RadioGroup<String>", args);
    }
    case "Card": {
      const p = node.props;
      const args: DartArg[] = [];
      if (p.color) args.push(named("color", v("color", () => colorExpr(p.color as ColorValue, ctx, node.id))));
      if (p.elevation !== undefined) args.push(named("elevation", v("elevation", () => dartNumber(p.elevation as number))));
      if (p.margin) args.push(named("margin", v("margin", () => dartEdgeInsets(p.margin as NonNullable<typeof p.margin>))));
      if (p.borderRadius !== undefined) args.push(named("shape", call("RoundedRectangleBorder", [named("borderRadius", dartRadius(p.borderRadius))])));
      if (p.clipBehavior && p.clipBehavior !== "none") args.push(named("clipBehavior", dartEnum("Clip", p.clipBehavior, CLIP)));
      return call("Card", [...args, ...childArg(node, ctx)]);
    }
    case "Opacity":
      return call("Opacity", [named("opacity", v("opacity", () => dartNumber(node.props.opacity))), ...childArg(node, ctx)]);
    case "AspectRatio":
      return call("AspectRatio", [named("aspectRatio", v("aspectRatio", () => dartNumber(node.props.aspectRatio))), ...childArg(node, ctx)]);
    case "Wrap": {
      const p = node.props;
      const args: DartArg[] = [];
      if (p.direction === "vertical") args.push(named("direction", raw("Axis.vertical")));
      if (p.alignment !== "start") args.push(named("alignment", dartEnum("WrapAlignment", p.alignment, WRAP_ALIGNMENT)));
      if (p.runAlignment !== "start") args.push(named("runAlignment", dartEnum("WrapAlignment", p.runAlignment, WRAP_ALIGNMENT)));
      if (p.crossAxisAlignment !== "start") args.push(named("crossAxisAlignment", dartEnum("WrapCrossAlignment", p.crossAxisAlignment, WRAP_CROSS)));
      if (p.spacing > 0 || isBound("spacing")) args.push(named("spacing", v("spacing", () => dartNumber(p.spacing))));
      if (p.runSpacing > 0 || isBound("runSpacing")) args.push(named("runSpacing", v("runSpacing", () => dartNumber(p.runSpacing))));
      args.push(...childrenArg(node, ctx));
      return call("Wrap", args);
    }
    case "AsyncBuilder": {
      const p = node.props;
      const status = getVariable(ctx.doc, p.statusVariableId);
      if (!status) diagnose(ctx, "warning", "codegen/missing-variable", "Async builder has no status variable; it shows its data child until one is chosen.", node.id);
      if (status) ctx.usesState = true;
      const test = status ? `ref.watch(${providerRef(status)})` : "''";
      const loadingChild = call("Column", [
        named("mainAxisSize", raw("MainAxisSize.min")),
        named("children", raw(`[const CircularProgressIndicator(), const SizedBox(height: 8), Text(${printExpr(dartString(p.loadingText), 0, 0)})]`)),
      ]);
      const loading = call("Center", [named("child", loadingChild)]);
      const error = call("Text", [positional(dartString(p.errorText))]);
      const data = node.children[0] ? genNode(node.children[0], ctx) : call("SizedBox.shrink");
      const dataCode = data.kind === "ternary" ? `(${printExpr(data, 0, 0)})` : printExpr(data, 0, 0);
      return raw(`${test} == 'loading' ? ${printExpr(loading, 0, 0)} : ${test} == 'error' ? ${printExpr(error, 0, 0)} : ${dataCode}`);
    }
    case "ListView": {
      const p = node.props;
      const args: DartArg[] = [];
      if (p.scrollDirection === "horizontal") args.push(named("scrollDirection", raw("Axis.horizontal")));
      if (p.padding) args.push(named("padding", v("padding", () => dartEdgeInsets(p.padding as NonNullable<typeof p.padding>))));
      if (p.shrinkWrap) args.push(named("shrinkWrap", raw("true")));
      const gap = p.itemSpacing > 0 ? call("SizedBox", [named(p.scrollDirection === "horizontal" ? "width" : "height", dartNumber(p.itemSpacing))]) : null;
      const built = p.data ? builderArgs(node, p.data, ctx) : null;
      if (built) {
        if (gap) return built.wrap(call("ListView.separated", [...args, ...built.args, named("separatorBuilder", raw(`(context, index) => ${printExpr(gap, 0, 0)}`))]));
        return built.wrap(call("ListView.builder", [...args, ...built.args]));
      }
      if (!p.data) args.push(...childrenArg(node, ctx, gap));
      return call("ListView", args);
    }
    case "SingleChildScrollView": {
      const p = node.props;
      const args: DartArg[] = [];
      if (p.scrollDirection === "horizontal") args.push(named("scrollDirection", raw("Axis.horizontal")));
      if (p.padding) args.push(named("padding", v("padding", () => dartEdgeInsets(p.padding as NonNullable<typeof p.padding>))));
      return call("SingleChildScrollView", [...args, ...childArg(node, ctx)]);
    }
    case "GridView": {
      const p = node.props;
      const spacing: DartArg[] = [];
      if (p.mainAxisSpacing > 0) spacing.push(named("mainAxisSpacing", dartNumber(p.mainAxisSpacing)));
      if (p.crossAxisSpacing > 0) spacing.push(named("crossAxisSpacing", dartNumber(p.crossAxisSpacing)));
      if (p.childAspectRatio !== 1) spacing.push(named("childAspectRatio", dartNumber(p.childAspectRatio)));
      const common: DartArg[] = [];
      if (p.scrollDirection === "horizontal") common.push(named("scrollDirection", raw("Axis.horizontal")));
      if (p.padding) common.push(named("padding", v("padding", () => dartEdgeInsets(p.padding as NonNullable<typeof p.padding>))));
      if (p.shrinkWrap) common.push(named("shrinkWrap", raw("true")));
      const built = p.data ? builderArgs(node, p.data, ctx) : null;
      if (built) {
        const delegate = call("SliverGridDelegateWithFixedCrossAxisCount", [named("crossAxisCount", dartNumber(p.crossAxisCount)), ...spacing]);
        return built.wrap(call("GridView.builder", [named("gridDelegate", delegate), ...common, ...built.args]));
      }
      const args: DartArg[] = [named("crossAxisCount", dartNumber(p.crossAxisCount)), ...spacing, ...common];
      if (!p.data) args.push(...childrenArg(node, ctx));
      return call("GridView.count", args);
    }
    case "ComponentInstance":
      return genInstance(node, ctx);
    case "CustomWidget":
      return genCustomWidget(node, ctx);
    case "SlotContent":
      // Only meaningful as a direct child of an instance, where `genInstance` consumes it.
      diagnose(ctx, "warning", "codegen/stray-slot-content", "Slot content outside a component instance is not exported.", node.id);
      return call("SizedBox.shrink");
    case "Unsupported":
      diagnose(ctx, "warning", "codegen/unsupported-widget", `Widget type "${node.originalType}" is not supported; exported as an empty SizedBox.shrink().`, node.id);
      return call("SizedBox.shrink");
  }
}

/* -------------------------------------------------------------- components */

const PARAM_SCHEMAS: Record<ExposableControlKind, z.ZodType> = {
  text: z.string(),
  number: z.number().finite(),
  boolean: z.boolean(),
  color: colorValueSchema,
  dimension: dimensionSchema,
  edgeInsets: edgeInsetsSchema,
  action: actionSchema,
};

const PARAM_TYPE: Record<ExposableControlKind, string> = {
  text: "String",
  number: "double",
  boolean: "bool",
  color: "Color",
  dimension: "double",
  edgeInsets: "EdgeInsets",
  action: "VoidCallback?", // refined by the callback signature (see `paramType`)
};

/** Parameter list of the callback each action property receives, as `ActionSignature` strings. */
const ACTION_SIGNATURE: Record<string, ActionSignature> = {
  "Button.onPressed": "",
  "IconButton.onPressed": "",
  "ListTile.onTap": "",
  "Text.onTap": "",
  "Icon.onTap": "",
  "Container.onTap": "",
  "Image.onTap": "",
  "Card.onTap": "",
  "TextField.onChanged": "String value",
  "TextField.onSubmitted": "String value",
  "Checkbox.onChanged": "bool? value",
  "Switch.onChanged": "bool? value",
  "Slider.onChanged": "double value",
};

const CALLBACK_TYPE: Record<string, string> = {
  "": "VoidCallback?",
  "bool? value": "ValueChanged<bool?>?",
  "String value": "ValueChanged<String>?",
  "double value": "ValueChanged<double>?",
};

function paramType(spec: ParamSpec): string {
  if (spec.kind === "action") return CALLBACK_TYPE[spec.signature ?? ""] ?? "VoidCallback?";
  return spec.kind === "number" && spec.integer ? "int" : PARAM_TYPE[spec.kind];
}

/** Dart expression for a parameter value; `null` (with a diagnostic) when the stored value has the wrong shape. */
function paramValueExpr(spec: ParamSpec, value: unknown, ctx: Ctx, nodeId: string): DartExpr | null {
  const parsed = PARAM_SCHEMAS[spec.kind].safeParse(value);
  if (!parsed.success) {
    diagnose(ctx, "error", "codegen/invalid-parameter", `Parameter "${spec.key}" has an invalid value; it was skipped.`, nodeId);
    return null;
  }
  const data = parsed.data as never;
  switch (spec.kind) {
    case "text":
      return dartString(data);
    case "number":
      return dartNumber(data);
    case "boolean":
      return raw(String(data));
    case "color":
      return colorExpr(data, ctx, nodeId);
    case "dimension":
      return dartDimension(data);
    case "edgeInsets":
      return dartEdgeInsets(data);
    case "action": {
      // Needs `context` (navigation), so this is only valid at call sites, never as a constructor default.
      const expr = actionExpr(data as Action, spec.signature ?? "", "null", ctx, nodeId);
      return raw(expr);
    }
  }
}

const RESERVED_MEMBERS = ["key", "build", "createElement", "hashCode", "runtimeType", "toString", "toStringShort", "noSuchMethod", "debugFillProperties"];

/** Names of every function a `call` action uses anywhere in the project (they become top-level stubs). */
function callNames(doc: ProjectDocument): Set<string> {
  const names = new Set<string>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (typeof value !== "object" || value === null) return;
    const record = value as Record<string, unknown>;
    if (record.type === "call" && typeof record.name === "string") names.add(record.name);
    Object.values(record).forEach(walk);
  };
  walk(doc.screens);
  walk(doc.components);
  return names;
}

function buildParams(component: ComponentDefinition, stubNames: ReadonlySet<string>): ParamSpec[] {
  // A parameter named like an action stub would shadow the top-level function inside the class.
  const taken = new Set([...RESERVED_MEMBERS, ...stubNames, ...(component.slots ?? []).map((s) => s.key)]);
  const out: ParamSpec[] = [];
  for (const exposed of component.exposedProps) {
    const res = resolveExposure(component, exposed);
    if (!res.ok) continue;
    const control = res.descriptor.control;
    if (control.kind === "text" || control.kind === "number" || control.kind === "boolean" || control.kind === "color" || control.kind === "dimension" || control.kind === "edgeInsets" || control.kind === "action") {
      out.push({
        key: exposed.key,
        name: uniqueName(toCamelCase(exposed.key, "value"), taken),
        kind: control.kind,
        integer: control.kind === "number" && control.integer === true,
        nodeId: exposed.target.nodeId,
        path: exposed.target.prop,
        current: res.current,
        signature: control.kind === "action" ? (ACTION_SIGNATURE[`${res.node.type}.${exposed.target.prop}`] ?? "") : undefined,
      });
    }
  }
  return out;
}

function genInstance(node: Extract<WidgetNode, { type: "ComponentInstance" }>, ctx: Ctx): DartExpr {
  const className = ctx.classNames.get(node.props.componentId);
  const specs = ctx.params.get(node.props.componentId);
  if (!className || !specs) {
    diagnose(ctx, "error", "codegen/missing-component", `Component "${node.props.componentId}" does not exist; exported as an empty SizedBox.shrink().`, node.id);
    return call("SizedBox.shrink");
  }
  ctx.usedComponents.add(node.props.componentId);
  const args: DartArg[] = [];
  const component = ctx.doc.components.find((c) => c.id === node.props.componentId);
  const slot = slotTarget(component);
  for (const spec of specs) {
    // A parameter with conditional values is always passed: the value it has without them (the variant's, else the definition's) is what the rules fall back to.
    const ruled = (node.propRules?.[spec.key]?.length ?? 0) > 0;
    if (!(spec.key in node.props.overrides) && !ruled) continue;
    const value = spec.key in node.props.overrides ? node.props.overrides[spec.key] : component ? baseParamValue(component, node.props.variant, spec.key, spec.current) : spec.current;
    const expr = paramValueExpr(spec, value, ctx, node.id);
    if (expr) args.push(named(spec.name, expr));
  }
  // Named slots first, then the default slot's `child`/`children` last (Flutter's `sort_child_properties_last`).
  for (const content of slotContents(node)) {
    const target = namedSlotTarget(component, content.props.slot);
    if (content.children.length === 0) continue;
    if (!target) diagnose(ctx, "error", "codegen/missing-slot", `Instance fills slot "${content.props.slot}", which "${component?.name ?? node.props.componentId}" does not have; the content was not exported.`, content.id);
    else if (slotTakesList(target)) args.push(named(content.props.slot, list(content.children.map((c) => genItem(c, ctx)))));
    else args.push(named(content.props.slot, genNode(content.children[0], ctx)));
  }
  const own = defaultSlotChildren(node);
  if (own.length > 0) {
    if (!slot) diagnose(ctx, "error", "codegen/missing-slot", `Instance has content but "${component?.name ?? node.props.componentId}" has no content slot; the content was not exported.`, node.id);
    else if (slotTakesList(slot)) args.push(named("children", list(own.map((c) => genItem(c, ctx)))));
    else args.push(named("child", genNode(own[0], ctx)));
  }
  const variant = component ? getVariant(component, node.props.variant) : undefined;
  return call(variant ? `${className}.${variant.key}` : className, args);
}

/** A constructor-argument / default expression for a custom widget prop value. */
function customValueExpr(prop: CustomWidgetProp, value: CustomPropValue, ctx?: Ctx, nodeId = ""): DartExpr {
  if (value === null) return raw("null");
  switch (prop.type) {
    case "string": return dartString(String(value));
    case "int":
    case "double": return dartNumber(Number(value));
    case "bool": return raw(value ? "true" : "false");
    case "color": return dartColorLiteral(String(value));
    case "asset": {
      const id = String(value);
      const path = ctx?.assetPaths.get(id);
      if (ctx) {
        if (path) ctx.assetsUsed.add(id);
        else diagnose(ctx, "error", "codegen/missing-asset", `Custom widget prop "${prop.key}" references asset "${id}", which does not exist; exported as an empty path.`, nodeId);
      }
      return dartString(path ?? "");
    }
    case "select": return prop.raw === true ? raw(String(value)) : dartString(String(value));
    case "action": {
      // The custom widget file needs a *constant* default for its const constructor: a top-level tear-off is constant,
      // a `() {}` literal is not. At a call site an empty callback is just an inline no-op closure.
      if (!ctx) return raw("_studioNoop");
      if (typeof value === "string" && value === "") return raw("() {}");
      return raw(actionExpr(value as Action, "", "() {}", ctx, nodeId));
    }
    case "widget": return raw("null");
  }
}

function genCustomWidget(node: Extract<WidgetNode, { type: "CustomWidget" }>, ctx: Ctx): DartExpr {
  const def = getCustomWidget(ctx.doc, node.props.widgetId);
  const className = ctx.classNames.get(node.props.widgetId);
  if (!def || !className) {
    diagnose(ctx, "error", "codegen/missing-custom-widget", `Custom widget "${node.props.widgetId}" does not exist; exported as an empty SizedBox.shrink().`, node.id);
    return call("SizedBox.shrink");
  }
  ctx.usedComponents.add(def.id);
  // A raw select value is a Dart token used at *this* call site, so the screen needs the widget's imports too.
  if (def.imports?.length && def.props.some((p) => p.type === "select" && p.raw === true && p.key in node.props.values)) {
    for (const uri of def.imports) ctx.flowImports.add(uri.startsWith("import ") ? uri : `import '${uri}';`);
  }
  const args: DartArg[] = [];
  for (const prop of def.props) {
    if (prop.type === "widget") {
      const child = customSlotBlocks(node).find((b) => b.props.slot === prop.key)?.children[0];
      if (child) args.push(named(prop.key, genNode(child, ctx)));
    } else if (prop.key in node.props.values || (node.propRules?.[prop.key]?.length ?? 0) > 0) {
      // A prop with conditional values is always passed (the rules fall back to what it has without them).
      const stored = node.props.values[prop.key];
      const value = stored === undefined ? (customPropInitial(prop) ?? "") : stored;
      args.push(named(prop.key, customValueExpr(prop, value, ctx, node.id)));
    }
  }
  return call(className, args);
}

/** `lib/shared/widgets/custom/<snake>.dart`: a `StatelessWidget` whose fields are the props and whose `build` is the written body. */
function generateCustomWidgetFile(def: CustomWidgetDefinition, className: string, path: string): ExportFile {
  const fields = def.props.map((p) => ({
    prop: p,
    type: (p.type === "widget" ? "Widget" : p.type === "string" || p.type === "asset" || p.type === "select" ? "String" : p.type === "color" ? "Color" : p.type === "action" ? "VoidCallback" : p.type) + (p.nullable ? "?" : ""),
  }));
  const ctorArgs = fields.map(({ prop }) => {
    if (prop.type === "widget") return `    this.${prop.key} = const SizedBox.shrink(),`;
    const initial = customPropInitial(prop);
    const printed = initial === undefined && prop.nullable ? "null" : printExpr(customValueExpr(prop, initial ?? ""), 4, 4 + `this.${prop.key} = const `.length);
    return `    this.${prop.key} = ${prop.type === "color" && !prop.nullable ? "const " : ""}${printed},`;
  });
  const imports = [...new Set([MATERIAL_IMPORT, ...(def.imports ?? [])])].sort().map((u) => `import '${u}';`);
  const hasAction = def.props.some((p) => p.type === "action");
  const docLines = [def.doc, ...def.props.filter((p) => p.label).map((p) => `[${p.key}]: ${p.label}`)]
    .flatMap((t) => (t ?? "").split("\n"))
    .filter((l) => l.trim() !== "")
    .map((l) => `/// ${l.trim()}`);
  const lines = [
    ...imports,
    "",
    ...(hasAction ? ["/// Constant no-op used when an instance does not set a callback.", "void _studioNoop() {}", ""] : []),
    ...docLines,
    `class ${className} extends StatelessWidget {`,
    ...(fields.length === 0 ? [`  const ${className}({super.key});`] : [`  const ${className}({`, "    super.key,", ...ctorArgs, "  });"]),
    ...(fields.length ? ["", ...fields.map(({ prop, type }) => `  final ${type} ${prop.key};`)] : []),
    "",
    "  @override",
    "  Widget build(BuildContext context) {",
    ...indentBody(def.body).map((l) => (l === "" ? l : `  ${l}`)),
    "  }",
    "}",
    "",
  ];
  return { path, content: lines.join("\n") };
}

/* ------------------------------------------------------------------- files */

function uniqueClassNames(doc: ProjectDocument): { screens: Map<string, string>; components: Map<string, string> } {
  const taken = new Set<string>();
  const screens = new Map<string, string>();
  const components = new Map<string, string>();
  doc.screens.forEach((s, i) => {
    let base = toPascalCase(s.name, `Screen${i + 1}`);
    if (!base.endsWith("Screen")) base += "Screen";
    screens.set(s.id, uniqueName(base, taken));
  });
  doc.components.forEach((c, i) => components.set(c.id, uniqueName(toPascalCase(c.name, `Component${i + 1}`), taken)));
  // Custom widgets share the map (ids never collide) so instances resolve their class and file the same way.
  customWidgetsOf(doc).forEach((w) => components.set(w.id, uniqueName(w.name, taken)));
  return { screens, components };
}

/** The flow methods of the file being generated, indented as class members, each preceded by a blank line. */
function flowMethodLines(ctx: Ctx): string[] {
  return ctx.flowMethods.flatMap((m) => ["", ...m.split("\n").map((l) => (l === "" ? l : `  ${l}`))]);
}

/** `import` block: Material first, then a blank line and sorted relative imports (computed from the file being generated). */
function importBlock(ctx: Ctx): string[] {
  const targets = new Set<string>();
  if (ctx.usesTokens) targets.add(TOKENS_PATH);
  for (const id of ctx.usedComponents) {
    const path = ctx.componentPaths.get(id);
    if (path) targets.add(path);
  }
  ctx.actionFiles.forEach((p) => targets.add(p));
  ctx.stateFiles.forEach((p) => targets.add(p));
  targets.delete(ctx.currentPath);
  const relative = [...targets].map((t) => relativeImport(ctx.currentPath, t)).sort();
  const lines = [...(ctx.usesConvert ? ["import 'dart:convert';"] : []), `import '${MATERIAL_IMPORT}';`];
  if (ctx.usesState) lines.push(`import '${RIVERPOD_IMPORT}';`);
  if (ctx.usesRouter) lines.push(`import '${GO_ROUTER_IMPORT}';`);
  lines.push(...[...ctx.flowImports].sort());
  if (relative.length) lines.push("", ...relative.map((r) => `import '${r}';`));
  return lines;
}

function beginFile(ctx: Ctx, owner: { screenId?: string; componentId?: string }, path: string): void {
  ctx.currentPath = path;
  ctx.screenId = owner.screenId ?? "";
  ctx.componentId = owner.componentId;
  ctx.usesTokens = false;
  ctx.usedComponents = new Set();
  ctx.usesRouter = false;
  ctx.flowImports = new Set();
  ctx.usesForm = false;
  ctx.dataDecls = [];
  ctx.rowScope = null;
  ctx.rowDepth = 0;
  ctx.screenParams = new Set();
  ctx.usesConvert = false;
  ctx.actionFiles = new Set();
  ctx.flowMethods = [];
  ctx.flowCount = 0;
  ctx.flowNames = new Set();
  ctx.readMode = "watch";
  ctx.usesState = false;
  ctx.usesStreams = false;
  ctx.watchedVariables = new Set();
  ctx.stateFiles = new Set();
  ctx.usesComponentScope = false;
}

function iconExpr(icon: string, ctx?: Ctx, nodeId?: string, extra: { color?: ColorValue; size?: number } = {}): DartExpr {
  const args: DartArg[] = [positional(dartIcon(icon as Parameters<typeof dartIcon>[0]))];
  if (extra.size !== undefined) args.push(named("size", dartNumber(extra.size)));
  if (extra.color && ctx && nodeId) args.push(named("color", colorExpr(extra.color, ctx, nodeId)));
  return call("Icon", args);
}

/** A title `Text(...)` with an optional `style:` (theme text style and/or explicit fields). */
function titleText(text: string, style: TextStyleProps | undefined, ctx: Ctx, nodeId: string): DartExpr {
  const args: DartArg[] = [positional(dartString(text))];
  const styleExpr = textStyleExpr(style, ctx, nodeId);
  if (styleExpr) args.push(named("style", styleExpr));
  return call("Text", args);
}

/** The chrome piece as a whole: `test ? Part(...) : null` while it has a condition (the Scaffold slots are nullable). */
function partWhen(vis: PartVisibility | undefined, expr: DartExpr, ctx: Ctx, nodeId: string): DartExpr {
  return vis ? ternary(visibilityExpr(vis, ctx, nodeId), expr, raw("null")) : expr;
}

/** One entry of a list of children: `if (test) Item(...)` while it has a condition. */
function itemWhen(vis: PartVisibility | undefined, expr: DartExpr, ctx: Ctx, nodeId: string): DartExpr {
  return vis ? ifItem(visibilityExpr(vis, ctx, nodeId), expr) : expr;
}

/** The Dart tests of a list of items (`undefined` for an item that is always there). */
function itemTests(items: readonly { visibleWhen?: PartVisibility }[], ctx: Ctx, nodeId: string): (string | undefined)[] {
  return items.map((i) => (i.visibleWhen ? visibilityExpr(i.visibleWhen, ctx, nodeId) : undefined));
}

/** `1 + (test ? 1 : 0)`: how many of the items are there right now. */
function countExpr(tests: readonly (string | undefined)[]): string {
  const fixed = tests.filter((t) => t === undefined).length;
  return [...(fixed > 0 ? [String(fixed)] : []), ...tests.filter((t): t is string => t !== undefined).map((t) => `(${t} ? 1 : 0)`)].join(" + ") || "0";
}

/**
 * The selected position among the items that are shown. `selectedIndex` of the model counts every item; with items that come and go,
 * the position is the number of shown items before it (the first item while the selected one is hidden).
 */
function selectedPositionExpr(tests: readonly (string | undefined)[], selected: number): string {
  if (tests.every((t) => t === undefined)) return String(selected);
  const before = countExpr(tests.slice(0, selected));
  const test = tests[selected];
  return test ? `${test} ? ${before} : 0` : before;
}

/** The conditional values of one part of the screen chrome (`appBar.title` -> `title`), or `undefined`. */
function chromeRules(sc: ScreenDocument["scaffold"], part: string): PropRules | undefined {
  const own = Object.entries(sc?.propRules ?? {}).filter(([path]) => path.startsWith(`${part}.`));
  return own.length > 0 ? Object.fromEntries(own.map(([path, list]) => [path.slice(part.length + 1), list])) : undefined;
}

/** A piece of the chrome with its conditional values: generated as it is and once per rule, then merged (see `ruledExpr`). */
function genChrome<T extends object>(ctx: Ctx, screenId: string, sc: ScreenDocument["scaffold"], part: string, config: T, gen: (config: T) => DartExpr): DartExpr {
  return ruledExpr(ctx, screenId, chromeRules(sc, part), (overrides) => {
    let next = config as Record<string, unknown>;
    for (const [path, value] of Object.entries(overrides)) next = setPathValue(next, path, value);
    return gen(next as T);
  }, sc?.propElse ? Object.fromEntries(Object.entries(sc.propElse).filter(([path]) => path.startsWith(`${part}.`)).map(([path, e]) => [path.slice(part.length + 1), e])) : undefined);
}

function genAppBar(screen: ScreenDocument, bar: NonNullable<NonNullable<ScreenDocument["scaffold"]>["appBar"]>, ctx: Ctx): DartExpr {
  const args: DartArg[] = [];
  if (bar.title !== "") args.push(named("title", partWhen(bar.titleVisibleWhen, titleText(bar.title, bar.titleStyle, ctx, screen.id), ctx, screen.id)));
  args.push(named("centerTitle", raw(String(bar.centerTitle))));
  if (!bar.automaticallyImplyLeading) args.push(named("automaticallyImplyLeading", raw("false")));
  else if (bar.leadingVisibleWhen) args.push(named("automaticallyImplyLeading", raw(conditionExpr(bar.leadingVisibleWhen.when, ctx, screen.id))));
  if (bar.backgroundColor) args.push(named("backgroundColor", colorExpr(bar.backgroundColor, ctx, screen.id)));
  if (bar.foregroundColor) args.push(named("foregroundColor", colorExpr(bar.foregroundColor, ctx, screen.id)));
  if (bar.elevation !== undefined) args.push(named("elevation", dartNumber(bar.elevation)));
  if (bar.tabs) {
    const tests = itemTests(bar.tabs, ctx, screen.id);
    const onTap = indexedCallback(bar.tabs.map((t) => t.onTap), ctx, screen.id, tests);
    args.push(
      named(
        "bottom",
        call("TabBar", [
          ...(bar.tabsScrollable ? [named("isScrollable", raw("true"))] : []),
          ...(onTap ? [named("onTap", raw(onTap))] : []),
          named("tabs", list(bar.tabs.map((t) => itemWhen(t.visibleWhen, call("Tab", [named("text", dartString(t.label)), ...(t.icon ? [named("icon", iconExpr(t.icon))] : [])]), ctx, screen.id)))),
        ]),
      ),
    );
  }
  if (bar.actions.length > 0) {
    args.push(
      named(
        "actions",
        list(
          bar.actions.map((a) => {
            const b: DartArg[] = [named("onPressed", raw(actionExpr(a.onPressed, "", "() {}", ctx, screen.id))), named("icon", iconExpr(a.icon, ctx, screen.id, { color: a.color, size: a.size }))];
            if (a.tooltip) b.push(named("tooltip", dartString(a.tooltip)));
            return itemWhen(a.visibleWhen, call("IconButton", b), ctx, screen.id);
          }),
        ),
      ),
    );
  }
  return call("AppBar", args);
}

/** `(index) => <VoidCallback?>[...][index]?.call()` for a row of tappable items, or `null` when none has an action. */
function indexedCallback(actions: (Action | undefined)[], ctx: Ctx, nodeId: string, tests: readonly (string | undefined)[] = []): string | null {
  const callbacks = actions.map((a) => (a ? actionExpr(a, "", "null", ctx, nodeId) : "null"));
  // An item that is not shown has no entry, so `index` (a position among the shown items) still lands on the right callback.
  const entries = callbacks.map((c, i) => (tests[i] ? `if (${tests[i]}) ${c}` : c));
  return callbacks.some((c) => c !== "null") ? `(index) => <VoidCallback?>[${entries.join(", ")}][index]?.call()` : null;
}

/** A custom widget used as `bottomNavigationBar`: constructor named args come from the scaffold's values. */
function genCustomBottomBar(screen: ScreenDocument, bar: NonNullable<NonNullable<ScreenDocument["scaffold"]>["customBottomBar"]>, ctx: Ctx): DartExpr {
  const def = getCustomWidget(ctx.doc, bar.widgetId);
  const className = ctx.classNames.get(bar.widgetId);
  if (!def || !className) {
    // A conditional value can temporarily point at another widget: warn, but keep the export compilable and the choice visible.
    if (bar.widgetId) diagnose(ctx, "warning", "codegen/missing-custom-widget", `Custom bottom bar "${bar.widgetId}" does not exist; exported as an empty box.`, screen.id);
    return call("Semantics", [named("label", dartString(bar.widgetId)), named("child", call("SizedBox.shrink"))]);
  }
  ctx.usedComponents.add(def.id);
  if (def.imports?.length && def.props.some((p) => p.type === "select" && p.raw === true && p.key in bar.values)) {
    for (const uri of def.imports) ctx.flowImports.add(uri.startsWith("import ") ? uri : `import '${uri}';`);
  }
  const args: DartArg[] = [];
  for (const prop of def.props) {
    if (prop.type === "widget" || !(prop.key in bar.values)) continue;
    const stored = bar.values[prop.key];
    args.push(named(prop.key, customValueExpr(prop, stored === undefined ? (customPropInitial(prop) ?? "") : stored, ctx, screen.id)));
  }
  return call(className, args);
}

function genBottomAppBar(screen: ScreenDocument, bar: NonNullable<NonNullable<ScreenDocument["scaffold"]>["bottomAppBar"]>, ctx: Ctx): DartExpr {
  const args: DartArg[] = [];
  if (bar.notch) args.push(named("shape", call("CircularNotchedRectangle")), named("notchMargin", dartNumber(6)));
  if (bar.backgroundColor) args.push(named("color", colorExpr(bar.backgroundColor, ctx, screen.id)));
  const buttons = bar.items.map((item) => {
    const b: DartArg[] = [named("onPressed", raw(actionExpr(item.onPressed, "", "() {}", ctx, screen.id))), named("icon", iconExpr(item.icon, ctx, screen.id, { color: item.iconColor }))];
    if (item.tooltip) b.push(named("tooltip", dartString(item.tooltip)));
    return itemWhen(item.visibleWhen, call("IconButton", b), ctx, screen.id);
  });
  args.push(named("child", call("Row", [named("mainAxisAlignment", raw("MainAxisAlignment.spaceAround")), named("children", list(buttons))])));
  return call("BottomAppBar", args);
}

function genBottomNav(screen: ScreenDocument, nav: NonNullable<NonNullable<ScreenDocument["scaffold"]>["bottomNav"]>, ctx: Ctx): DartExpr {
  const tests = itemTests(nav.items, ctx, screen.id);
  const args: DartArg[] = [named("selectedIndex", raw(selectedPositionExpr(tests, nav.selectedIndex)))];
  const onSelected = indexedCallback(nav.items.map((item) => item.onTap), ctx, screen.id, tests);
  if (onSelected) args.push(named("onDestinationSelected", raw(onSelected)));
  if (nav.backgroundColor) args.push(named("backgroundColor", colorExpr(nav.backgroundColor, ctx, screen.id)));
  args.push(
    named(
      "destinations",
      list(nav.items.map((item) => itemWhen(item.visibleWhen, call("NavigationDestination", [
          named("icon", iconExpr(item.icon, ctx, screen.id, { color: item.iconColor, size: item.iconSize })),
          ...(item.selectedIcon ? [named("selectedIcon", iconExpr(item.selectedIcon, ctx, screen.id, { color: item.iconColor, size: item.iconSize }))] : []),
          named("label", dartString(item.label)),
        ]), ctx, screen.id))),
    ),
  );
  return call("NavigationBar", args);
}

function genFab(screen: ScreenDocument, fab: NonNullable<NonNullable<ScreenDocument["scaffold"]>["fab"]>, ctx: Ctx): DartExpr {
  const args: DartArg[] = [named("onPressed", raw(actionExpr(fab.onPressed, "", "() {}", ctx, screen.id)))];
  if (fab.backgroundColor) args.push(named("backgroundColor", colorExpr(fab.backgroundColor, ctx, screen.id)));
  if (fab.foregroundColor) args.push(named("foregroundColor", colorExpr(fab.foregroundColor, ctx, screen.id)));
  if (fab.label) {
    args.push(named("icon", iconExpr(fab.icon, ctx, screen.id, { size: fab.iconSize })), named("label", call("Text", [positional(dartString(fab.label))])));
    return call("FloatingActionButton.extended", args);
  }
  args.push(named("child", iconExpr(fab.icon, ctx, screen.id, { size: fab.iconSize })));
  return call("FloatingActionButton", args);
}

function genDrawer(screen: ScreenDocument, drawer: NonNullable<NonNullable<ScreenDocument["scaffold"]>["drawer"]>, ctx: Ctx): DartExpr {
  const children: DartExpr[] = [];
  if (drawer.title !== "") children.push(itemWhen(drawer.headerVisibleWhen, call("DrawerHeader", [named("child", titleText(drawer.title, drawer.titleStyle, ctx, screen.id))]), ctx, screen.id));
  for (const item of drawer.items) {
    const resolved = item.onTap ? resolveAction(item.onTap, "", ctx, screen.id) : null;
    // Close the drawer first, then run the action.
    const onTap = resolved ? `() { Navigator.of(context).pop(); ${resolved.call}; }` : "() => Navigator.of(context).pop()";
    children.push(itemWhen(item.visibleWhen, call("ListTile", [named("leading", iconExpr(item.icon, ctx, screen.id, { color: item.iconColor, size: item.iconSize })), named("title", call("Text", [positional(dartString(item.label))])), named("onTap", raw(onTap))]), ctx, screen.id));
  }
  return call("Drawer", [named("child", call("ListView", [named("padding", raw("EdgeInsets.zero")), named("children", list(children))]))]);
}

/** Widgets a `RefreshIndicator` can react to when they are the screen body. */
const SCROLLABLE_ROOTS: ReadonlySet<string> = new Set(["ListView", "SingleChildScrollView"]);

/** Variable ids referenced anywhere on a screen (widget bindings, flows, chrome). */
function usedVariableIdsInScreen(screen: ScreenDocument): Set<string> {
  const out = new Set<string>();
  const walk = (n: WidgetNode) => {
    for (const use of nodeVariableUses(n)) out.add(use.variableId);
    for (const child of n.children ?? []) walk(child);
  };
  walk(screen.root);
  for (const value of Object.values(screen.scaffold ?? {})) {
    if (value && typeof value === "object") for (const use of actionVariableUses(value)) out.add(use.variableId);
  }
  return out;
}

function generateScreenFile(screen: ScreenDocument, className: string, ctx: Ctx): ExportFile {
  const path = ctx.screenPaths.get(screen.id) ?? screenPath("screen", className);
  beginFile(ctx, { screenId: screen.id }, path);
  ctx.bindings = null;
  const params = routeParams(ctx.routes.get(screen.id) ?? "");
  ctx.screenParams = new Set(params);
  const sc = screen.scaffold;
  const scaffoldArgs: DartArg[] = [];
  const backgroundRules = sc?.propRules?.backgroundColor;
  if (sc?.backgroundColor || backgroundRules?.length) {
    scaffoldArgs.push(
      named(
        "backgroundColor",
        ruledExpr(ctx, screen.id, backgroundRules ? { backgroundColor: backgroundRules } : undefined, (overrides) => {
          const color = ("backgroundColor" in overrides ? overrides.backgroundColor : sc?.backgroundColor) as ColorValue | undefined;
          return color ? colorExpr(color, ctx, screen.id) : raw("null");
        }),
      ),
    );
  }
  if (sc?.appBar) scaffoldArgs.push(named("appBar", partWhen(sc.appBar.visibleWhen, genChrome(ctx, screen.id, sc, "appBar", sc.appBar, (c) => genAppBar(screen, c, ctx)), ctx, screen.id)));
  if (sc?.drawer) scaffoldArgs.push(named("drawer", partWhen(sc.drawer.visibleWhen, genChrome(ctx, screen.id, sc, "drawer", sc.drawer, (c) => genDrawer(screen, c, ctx)), ctx, screen.id)));
  if (sc?.endDrawer) scaffoldArgs.push(named("endDrawer", partWhen(sc.endDrawer.visibleWhen, genChrome(ctx, screen.id, sc, "endDrawer", sc.endDrawer, (c) => genDrawer(screen, c, ctx)), ctx, screen.id)));
  /** The body inside its `SafeArea` (with the screen's conditional values on `top` / `bottom`). */
  const safeBody = (child: DartExpr): DartExpr =>
    ruledExpr(ctx, screen.id, chromeRules(sc, "safeArea"), (overrides) => {
      let area = sc?.safeArea;
      if (area) for (const [path, value] of Object.entries(overrides)) area = setPathValue(area, path, value) as NonNullable<typeof area>;
      const args: DartArg[] = [];
      if (area?.top === false) args.push(named("top", raw("false")));
      if (area?.bottom === false) args.push(named("bottom", raw("false")));
      return call("SafeArea", [...args, named("child", child)]);
    });
  // Screen events: any of them makes the screen a stateful widget (`ref` and the lifecycle live in the State).
  const eventCall = (flow: FlowAction | undefined): string | undefined => {
    if (!flow || flowToSteps(flow).length === 0) return undefined;
    ctx.usesState = true;
    return resolveAction(flow, "", ctx, screen.id)?.call;
  };
  const loadCall = eventCall(sc?.onLoad);
  const resumeCall = eventCall(sc?.onResume);
  const pauseCall = eventCall(sc?.onPause);
  // `onRefresh` must return a Future: an async flow is awaited as is, a synchronous one is wrapped.
  const refreshCall = eventCall(sc?.onRefresh);
  const refreshAsync = refreshCall !== undefined && ctx.flowMethods[ctx.flowMethods.length - 1]?.startsWith("Future<void>") === true;
  // `dispose` has no usable `context` and cannot wait: the command layer only lets plain steps in; this is the safety net for hand-edited files.
  let disposeCall: string | undefined;
  if (sc?.onDispose && flowToSteps(sc.onDispose).length > 0) {
    const before = { methods: ctx.flowMethods.length, count: ctx.flowCount, names: new Set(ctx.flowNames) };
    const resolved = resolveAction(sc.onDispose, "", ctx, screen.id);
    const method = ctx.flowMethods[ctx.flowMethods.length - 1] ?? "";
    if (resolved && (/\bcontext\b/.test(resolved.call) || method.startsWith("Future<"))) {
      ctx.flowMethods.length = before.methods;
      ctx.flowCount = before.count;
      ctx.flowNames = before.names;
      diagnose(ctx, "error", "codegen/dispose-flow", "The On dispose flow needs a BuildContext or waits; it is not exported (State.dispose can do neither).", screen.id);
    } else {
      disposeCall = resolved?.call;
      if (disposeCall !== undefined) ctx.usesState = true;
    }
  }
  const observed = resumeCall !== undefined || pauseCall !== undefined;
  let rootExpr = genNode(screen.root, ctx);
  if (refreshCall !== undefined) {
    if (!SCROLLABLE_ROOTS.has(screen.root.type)) diagnose(ctx, "warning", "codegen/refresh-not-scrollable", "On refresh needs a scrolling screen body (List or Scroll view): pull-to-refresh only works on scrollable content.", screen.root.id);
    rootExpr = call("RefreshIndicator", [named("onRefresh", raw(refreshAsync ? `() => ${refreshCall}` : `() async => ${refreshCall}`)), named("child", rootExpr)]);
  }
  const bodyIndex = scaffoldArgs.length;
  scaffoldArgs.push(named("body", safeBody(rootExpr)));
  if (sc?.fab) {
    scaffoldArgs.push(named("floatingActionButton", partWhen(sc.fab.visibleWhen, genChrome(ctx, screen.id, sc, "fab", sc.fab, (c) => genFab(screen, c, ctx)), ctx, screen.id)));
    const fab = sc.fab;
    const locationRules = chromeRules(sc, "fab")?.location;
    if (fab.location !== "endFloat" || locationRules?.length) {
      scaffoldArgs.push(named("floatingActionButtonLocation", ruledExpr(ctx, screen.id, locationRules ? { location: locationRules } : undefined, (overrides) => raw(`FloatingActionButtonLocation.${"location" in overrides ? String(overrides.location) : fab.location}`))));
    }
  }
  if (sc?.bottomNav) scaffoldArgs.push(named("bottomNavigationBar", partWhen(sc.bottomNav.visibleWhen, genChrome(ctx, screen.id, sc, "bottomNav", sc.bottomNav, (c) => genBottomNav(screen, c, ctx)), ctx, screen.id)));
  if (sc?.bottomAppBar) scaffoldArgs.push(named("bottomNavigationBar", partWhen(sc.bottomAppBar.visibleWhen, genChrome(ctx, screen.id, sc, "bottomAppBar", sc.bottomAppBar, (c) => genBottomAppBar(screen, c, ctx)), ctx, screen.id)));
  if (sc?.customBottomBar) scaffoldArgs.push(named("bottomNavigationBar", genChrome(ctx, screen.id, sc, "customBottomBar", sc.customBottomBar, (c) => genCustomBottomBar(screen, c, ctx))));
  // A Validate form step needs the screen's fields inside a `Form` (decided now: steps in the FAB or bottom bar count too).
  if (ctx.usesForm) scaffoldArgs[bodyIndex] = named("body", safeBody(call("Form", [named("key", raw("_formKey")), named("child", rootExpr)])));
  const scaffold = call("Scaffold", scaffoldArgs);
  // A TabBar needs a controller above it.
  const tabbed = sc?.appBar?.tabs ? call("DefaultTabController", [named("length", raw(countExpr(itemTests(sc.appBar.tabs, ctx, screen.id)))), named("child", scaffold)]) : scaffold;
  // Status bar icons/color: `auto` with no color leaves Flutter's own choice (the app bar sets it).
  const bar = sc?.statusBar;
  const overlayOf = (b: NonNullable<typeof bar>): DartArg[] => {
    const args: DartArg[] = [];
    if (b.icons !== "auto") {
      args.push(named("statusBarIconBrightness", raw(`Brightness.${b.icons}`)));
      args.push(named("statusBarBrightness", raw(`Brightness.${b.icons === "dark" ? "light" : "dark"}`))); // iOS names the *page* brightness
    }
    if (b.color) args.push(named("statusBarColor", colorExpr(b.color, ctx, screen.id)));
    return args;
  };
  const barRules = chromeRules(sc, "statusBar");
  const overlay =
    bar && (overlayOf(bar).length > 0 || barRules)
      ? ruledExpr(ctx, screen.id, barRules, (overrides) => {
          let next = bar;
          for (const [path, value] of Object.entries(overrides)) next = setPathValue(next, path, value) as typeof next;
          return call("SystemUiOverlayStyle", overlayOf(next));
        })
      : null;
  if (overlay) ctx.flowImports.add(SERVICES_IMPORT);
  const body = overlay ? call("AnnotatedRegion<SystemUiOverlayStyle>", [named("value", overlay), named("child", tabbed)]) : tabbed;
  const returnExpr = printExpr(body, 4, 4 + "return ".length);

  const stateful = loadCall !== undefined || observed || disposeCall !== undefined || refreshCall !== undefined || ctx.usesForm;
  // Route parameters are fields of the widget; the State reads them through `widget`.
  const aliases = stateful ? params.filter((p) => new RegExp(`\\b${p}\\b`).test(`${returnExpr}\n${ctx.flowMethods.join("\n")}`)).map((p) => `    final ${p} = widget.${p};`) : [];
  const content = [
    ...importBlock(ctx),
    "",
    `class ${className} extends ${stateful ? (ctx.usesState ? "ConsumerStatefulWidget" : "StatefulWidget") : ctx.usesState ? "ConsumerWidget" : "StatelessWidget"} {`,
    // Route parameters (`/product/:id`) arrive as required `String` fields, filled by the router.
    ...(params.length === 0 ? [`  const ${className}({super.key});`] : [`  const ${className}({`, "    super.key,", ...params.map((p) => `    required this.${p},`), "  });", "", ...params.map((p) => `  final String ${p};`)]),
    ...(stateful
      ? [
          "",
          "  @override",
          `  ${ctx.usesState ? "ConsumerState" : "State"}<${className}> createState() => _${className}State();`,
          "}",
          "",
          `class _${className}State extends ${ctx.usesState ? "ConsumerState" : "State"}<${className}>${observed ? " with WidgetsBindingObserver" : ""} {`,
          ...(ctx.usesForm ? ["  final GlobalKey<FormState> _formKey = GlobalKey<FormState>();"] : []),
          ...(observed ? [...(ctx.usesForm ? [""] : []), "  bool _inBackground = false;"] : []),
          ...(loadCall !== undefined || observed
            ? [
                ...(ctx.usesForm || observed ? [""] : []),
                "  @override",
                "  void initState() {",
                "    super.initState();",
                ...(observed ? ["    WidgetsBinding.instance.addObserver(this);"] : []),
                ...(loadCall !== undefined
                  ? ["    // Runs once when the screen opens, after the first frame (so `context` is ready).", "    WidgetsBinding.instance.addPostFrameCallback((_) {", `      if (mounted) ${loadCall};`, "    });"]
                  : []),
                "  }",
              ]
            : []),
          ...(observed
            ? [
                "",
                "  @override",
                "  void didChangeAppLifecycleState(AppLifecycleState state) {",
                "    // `inactive` and `paused` both mean the app left the foreground: run On pause once, and On resume once on the way back.",
                "    if (state == AppLifecycleState.resumed) {",
                "      if (!_inBackground) return;",
                "      _inBackground = false;",
                ...(resumeCall !== undefined ? [`      if (mounted) ${resumeCall};`] : []),
                "    } else if (state == AppLifecycleState.paused || state == AppLifecycleState.inactive) {",
                "      if (_inBackground) return;",
                "      _inBackground = true;",
                ...(pauseCall !== undefined ? [`      if (mounted) ${pauseCall};`] : []),
                "    }",
                "  }",
              ]
            : []),
          ...(observed || disposeCall !== undefined
            ? [
                "",
                "  @override",
                "  void dispose() {",
                ...(observed ? ["    WidgetsBinding.instance.removeObserver(this);"] : []),
                ...(disposeCall !== undefined ? ["    // Runs when the screen is removed. No BuildContext is available here.", `    ${disposeCall};`] : []),
                "    super.dispose();",
                "  }",
              ]
            : []),
        ]
      : []),
    "",
    "  @override",
    `  Widget build(BuildContext context${ctx.usesState && !stateful ? ", WidgetRef ref" : ""}) {`,
    ...aliases,
    // Only screen variables that flows write with `ref.read` need a listener: a widget binding already calls `ref.watch` and keeps the provider alive.
    ...(() => {
      if (!ctx.usesState) return [];
      const used = usedVariableIdsInScreen(screen);
      const needed = variablesOf(ctx.doc).filter((v) => v.scope.type === "screen" && v.scope.screenId === screen.id && used.has(v.id) && !ctx.watchedVariables.has(v.id));
      return needed.length > 0 ? ["    // Keep flow-written screen variables alive while this screen is mounted.", ...needed.map((v) => `    ref.listen(${providerRef(v)}, (previous, next) {});`)] : [];
    })(),
    `    return ${returnExpr};`,
    "  }",
    ...flowMethodLines(ctx),
    "}",
    "",
    ...ctx.dataDecls.flatMap((d) => [d, ""]),
  ].join("\n");
  return { path, content };
}

function generateComponentFile(component: ComponentDefinition, className: string, specs: ParamSpec[], ctx: Ctx): ExportFile {
  const path = ctx.componentPaths.get(component.id) ?? componentPath(className);
  beginFile(ctx, { componentId: component.id }, path);
  ctx.bindings = new Map(specs.map((s) => [bindKey(s.nodeId, s.path), s.name]));
  const slot = slotTarget(component);
  // Every slot node and the constructor parameter that feeds it: `children`/`child` for the default slot, the slot's name otherwise.
  const slotDefs: { param: string; list: boolean }[] = [];
  ctx.slots = new Map();
  if (slot) {
    const def = { param: slotTakesList(slot) ? "children" : "child", list: slotTakesList(slot) };
    ctx.slots.set(slot.id, def);
    slotDefs.push(def);
  }
  for (const extra of component.slots ?? []) {
    const node = namedSlotTarget(component, extra.key);
    if (!node) continue;
    const def = { param: extra.key, list: slotTakesList(node) };
    ctx.slots.set(node.id, def);
    slotDefs.push(def);
  }
  const slotParams = slotDefs.map((d) => (d.list ? `this.${d.param} = const []` : `this.${d.param}`));
  const slotParam = slotParams.length > 0 ? slotParams : null;
  // The default constructor uses the definition's values; every variant is a named constructor with its own defaults.
  const constructors = [{ name: className, values: {} as Record<string, unknown> }, ...(component.variants ?? []).map((v) => ({ name: `${className}.${v.key}`, values: v.values }))];
  ctx.constOnly = true;
  const ctor = constructors.map(({ name, values }) => {
    // Action parameters are nullable callbacks without a default (a default would need `context`).
    const defaults = specs.map((s) => ({ spec: s, expr: s.kind === "action" ? null : (paramValueExpr(s, s.key in values ? values[s.key] : s.current, ctx, s.nodeId) ?? raw("null")) }));
    if (specs.length === 0 && !slotParam) return [`  const ${name}({super.key});`];
    return [
      `  const ${name}({`,
      "    super.key,",
      // Default values must be constant expressions; Dart does not infer `const` for constructor calls there.
      ...defaults.map(({ spec, expr }) => {
        if (!expr) return `    this.${spec.name},`;
        const printed = printExpr(expr, 4, 4 + `this.${spec.name} = const `.length);
        return `    this.${spec.name} = ${/^(Color|EdgeInsets)\b/.test(printed) ? "const " : ""}${printed},`;
      }),
      ...(slotParam ? slotParam.map((s) => `    ${s},`) : []),
      "  });",
    ];
  }).flatMap((lines, i) => (i === 0 ? lines : ["", ...lines]));
  ctx.constOnly = false;
  const root = printExpr(genNode(component.root, ctx), 4, 4 + "return ".length);
  ctx.bindings = null;
  ctx.slots = new Map();

  const fields = [
    ...specs.map((s) => `  final ${paramType(s)} ${s.name};`),
    ...slotDefs.map((d) => (d.list ? `  final List<Widget> ${d.param};` : `  final Widget? ${d.param};`)),
  ];

  // A component with its own state keeps one `_scope` per instance in a State object; parameters are read through `widget`.
  const stateful = ctx.usesComponentScope;
  const aliases = stateful
    ? [...specs.map((s) => s.name), ...slotDefs.map((d) => d.param)].filter((n) => new RegExp(`\\b${n}\\b`).test(`${root}\n${ctx.flowMethods.join("\n")}`)).map((n) => `    final ${n} = widget.${n};`)
    : [];
  const content = [
    ...importBlock(ctx),
    "",
    `class ${className} extends ${stateful ? "ConsumerStatefulWidget" : ctx.usesState ? "ConsumerWidget" : "StatelessWidget"} {`,
    ...ctor,
    ...(fields.length ? ["", ...fields] : []),
    ...(stateful ? ["", "  @override", `  ConsumerState<${className}> createState() => _${className}State();`, "}", "", `class _${className}State extends ConsumerState<${className}> {`, "  /// Identifies this instance: every instance has its own copy of the component's state.", "  final Object _scope = Object();"] : []),
    "",
    "  @override",
    `  Widget build(BuildContext context${ctx.usesState && !stateful ? ", WidgetRef ref" : ""}) {`,
    ...aliases,
    `    return ${root};`,
    "  }",
    ...flowMethodLines(ctx),
    "}",
    "",
    ...ctx.dataDecls.flatMap((d) => [d, ""]),
  ].join("\n");
  return { path, content };
}

const IMAGE_EXTENSIONS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

/** `assets/images/<snake_name>.<ext>`, unique per asset. */
function assetPaths(doc: ProjectDocument): Map<string, string> {
  const taken = new Set<string>();
  const paths = new Map<string, string>();
  doc.assets.forEach((a, i) => {
    const ext = IMAGE_EXTENSIONS[a.mimeType] ?? "bin";
    const base = toSnakeCase(a.name.replace(/\.[A-Za-z0-9]+$/, "")) || `image_${i + 1}`;
    paths.set(a.id, `assets/images/${uniqueName(base, taken)}.${ext}`);
  });
  return paths;
}

/** First screen is the app's home (`/`); the others get `/<file name without _screen>`. */
function routePaths(doc: ProjectDocument, screenNames: Map<string, string>): Map<string, string> {
  const paths = new Map<string, string>();
  // Explicit routes first: they are reserved, so derived ones never collide with them.
  const taken = new Set<string>(doc.screens.flatMap((s) => (s.route ? [s.route] : [])));
  if (!doc.screens[0]?.route) taken.add("/");
  doc.screens.forEach((screen, i) => {
    if (screen.route) {
      paths.set(screen.id, screen.route);
      return;
    }
    if (i === 0) {
      paths.set(screen.id, "/");
      return;
    }
    const slug = toSnakeCase(screenNames.get(screen.id) ?? "").replace(/_screen$/, "") || `screen${i + 1}`;
    let path = `/${slug}`;
    for (let n = 2; taken.has(path); n += 1) path = `/${slug}${n}`;
    taken.add(path);
    paths.set(screen.id, path);
  });
  return paths;
}

function generateRouterFile(doc: ProjectDocument, ctx: Ctx, screenNames: Map<string, string>): ExportFile {
  beginFile(ctx, {}, ROUTER_PATH);
  const guards = guardsOf(doc);
  const pathOf = (s: ScreenDocument) => ctx.routes.get(s.id) ?? "/";
  // A screen whose path extends another screen's path (`/settings` → `/settings/profile`) nests under it, so
  // `context.go('/settings/profile')` builds the stack `/settings` → profile, as go_router intends.
  const parentOf = (s: ScreenDocument): ScreenDocument | undefined =>
    doc.screens
      .filter((o) => o.id !== s.id && pathOf(o) !== "/" && pathOf(s).startsWith(`${pathOf(o)}/`))
      .sort((a, b) => pathOf(b).length - pathOf(a).length)[0];
  const builder = (s: ScreenDocument) => {
    const params = routeParams(pathOf(s));
    const cls = screenNames.get(s.id);
    const child = params.length === 0 ? `const ${cls}()` : `${cls}(${params.map((p) => `${p}: state.pathParameters['${p}']!`).join(", ")})`;
    const transition = s.pageTransition;
    if (transition && transition !== "default") {
      claimAnimations(ctx);
      return `(context, state) => studioPage(context, state, child: ${child}, transition: StudioPageTransition.${transition})`;
    }
    return `(context, state) => ${child}`;
  };
  const emit = (s: ScreenDocument, indent: string, base: string): string[] => {
    const children = doc.screens.filter((c) => parentOf(c)?.id === s.id);
    const path = base === "" ? pathOf(s) : pathOf(s).slice(base.length + 1);
    const usesPage = Boolean(s.pageTransition && s.pageTransition !== "default");
    const routeKey = usesPage ? "pageBuilder" : "builder";
    if (children.length === 0) return [`${indent}GoRoute(path: '${path}', ${routeKey}: ${builder(s)}),`];
    return [
      `${indent}GoRoute(`,
      `${indent}  path: '${path}',`,
      `${indent}  ${routeKey}: ${builder(s)},`,
      `${indent}  routes: <RouteBase>[`,
      ...children.flatMap((c) => emit(c, `${indent}    `, pathOf(s))),
      `${indent}  ],`,
      `${indent}),`,
    ];
  };
  const roots = doc.screens.filter((s) => !parentOf(s));
  const notFound = doc.routing?.notFoundScreenId;
  // Local Run opens on the screen being edited; its route parameters get a sample value.
  const startScreen = doc.screens.find((s) => s.id === ctx.options.run?.startScreenId) ?? doc.screens[0];
  const startLocation = pathOf(startScreen).replace(/:[A-Za-z0-9]+/g, "1");
  // Guards: the first one whose condition is true for a screen in its scope sends the user to its redirect screen.
  const guardLines: string[] = [];
  const watched = new Set<string>();
  if (guards.length > 0) {
    const g: FlowGen = { ctx, nodeId: "routing", signature: "", used: new Set(), loopDepth: 0, seq: 0 };
    ctx.readMode = "read";
    for (const guard of guards) {
      const target = doc.screens.find((s) => s.id === guard.redirectTo);
      const targetPath = target ? pathOf(target) : "/";
      const listed = `{${guard.scope.screenIds.flatMap((id) => (ctx.routes.has(id) ? [`'${ctx.routes.get(id)}'`] : [])).join(", ")}}`;
      const cover = guard.scope.mode === "all" ? [] : [guard.scope.mode === "only" ? `${listed}.contains(path)` : `!${listed}.contains(path)`];
      const condition = flowCondition(g, guard.condition, new Map());
      guardLines.push(`// ${guard.name.replace(/[\r\n]+/g, " ")}`, `if (${[`path != '${targetPath}'`, ...cover, `(${condition})`].join(" && ")}) return '${targetPath}';`);
      conditionVariableIds(guard.condition).forEach((id) => watched.add(id));
    }
    ctx.readMode = "watch";
  }
  const stateImports = [...ctx.stateFiles].map((p) => relativeImport(ROUTER_PATH, p));
  const imports = [...doc.screens.map((s) => relativeImport(ROUTER_PATH, ctx.screenPaths.get(s.id) ?? "")), ...stateImports].sort().map((i) => `import '${i}';`);
  /** Arguments of the `GoRouter(...)` call at `indent` (2 spaces for the plain global, 4 inside the provider). */
  const routerArgs = (indent: string) => [
    `${indent}initialLocation: '${startLocation}',`,
    ...(guards.length > 0
      ? [`${indent}refreshListenable: refresh,`, `${indent}redirect: (context, state) {`, `${indent}  final path = state.fullPath;`, `${indent}  if (path == null) return null;`, ...guardLines.map((l) => `${indent}  ${l}`), `${indent}  return null;`, `${indent}},`]
      : []),
    ...(notFound ? [`${indent}errorBuilder: (context, state) => const ${screenNames.get(notFound)}(),`] : []),
    `${indent}routes: <RouteBase>[`,
    ...roots.flatMap((r) => emit(r, `${indent}  `, "")),
    `${indent}],`,
  ];
  const content =
    guards.length === 0
      ? [`import '${GO_ROUTER_IMPORT}';`, ...(ctx.usesAnimations ? [`import '${relativeImport(ROUTER_PATH, ANIMATIONS_PATH)}';`] : []), "", ...imports, "", "/// One route per screen; the first screen is the home route. Screens whose path extends another screen's are nested.", "final GoRouter appRouter = GoRouter(", ...routerArgs("  "), ");", ""]
      : [
          "import 'package:flutter/foundation.dart';",
          `import '${RIVERPOD_IMPORT}';`,
          `import '${GO_ROUTER_IMPORT}';`,
          ...(ctx.usesAnimations ? [`import '${relativeImport(ROUTER_PATH, ANIMATIONS_PATH)}';`] : []),
          "",
          ...imports,
          "",
          "/// One route per screen; the first screen is the home route. Guards read the app state, so the router lives in a provider",
          "/// and re-runs its redirects whenever a variable a guard reads changes.",
          "final routerProvider = Provider<GoRouter>((ref) {",
          "  final refresh = ValueNotifier<int>(0);",
          "  ref.onDispose(refresh.dispose);",
          ...[...watched].flatMap((id) => {
            const v = getVariable(doc, id);
            return v ? [`  ref.listen(${providerName(v)}, (_, __) => refresh.value++);`] : [];
          }),
          "  return GoRouter(",
          ...routerArgs("    "),
          "  );",
          "});",
          "",
        ];
  return { path: ROUTER_PATH, content: content.join("\n") };
}

/** `.copyWith(primary: const Color(…), …)` for the replaced roles of one mode, or "" when there are none. */
function roleOverridesDart(overrides: Partial<Record<string, string>> | undefined): string {
  const entries = Object.entries(overrides ?? {}).filter((e): e is [string, string] => e[1] !== undefined);
  if (entries.length === 0) return "";
  return `.copyWith(${entries.map(([role, hex]) => `${role}: ${printExpr(dartColorLiteral(hex), 0, 0)}`).join(", ")})`;
}

/** Native files of the mobile config: hand-written files plus the auto-generated manifest / Info.plist. */
function mobileFiles(doc: ProjectDocument): ExportFile[] {
  const out: ExportFile[] = [];
  const mobile = doc.mobile;
  if (!mobile) return out;
  const permissions = mobile.permissions ?? [];
  const descriptions: Record<string, string> = {
    camera: "Take photos and videos",
    photos: "Pick images from your library",
    location: "Show content near you",
    notification: "Send you notifications",
    microphone: "Record audio",
    contacts: "Read your contacts",
    storage: "Read files from your device",
    biometric: "Unlock with biometrics",
  };
  const nativePaths = new Set((mobile.nativeFiles ?? []).map((f) => f.path));
  if (!nativePaths.has("android/app/build.gradle") && (mobile.minSdk !== undefined || mobile.targetSdk !== undefined || mobile.compileSdk !== undefined)) {
    out.push({
      path: "android/app/build.gradle",
      content: [
        "plugins {",
        '    id "com.android.application"',
        '    id "kotlin-android"',
        '    id "dev.flutter.flutter-gradle-plugin"',
        "}",
        "",
        "android {",
        `    namespace = "${mobile.appId ?? "com.example.studio_app"}"`,
        `    compileSdk = ${mobile.compileSdk ?? 34}`,
        "",
        "    defaultConfig {",
        `        applicationId = "${mobile.appId ?? "com.example.studio_app"}"`,
        `        minSdk = ${mobile.minSdk ?? 21}`,
        `        targetSdk = ${mobile.targetSdk ?? 34}`,
        '        versionCode = flutter.versionCode',
        '        versionName = flutter.versionName',
        "    }",
        "",
        "    buildTypes {",
        "        release {",
        '            signingConfig = signingConfigs.debug',
        "        }",
        "    }",
        "}",
        "",
      ].join("\n"),
    });
  }
  if (!nativePaths.has("android/app/src/main/AndroidManifest.xml") && !nativePaths.has("ios/Runner/Info.plist") && (permissions.length > 0 || (mobile.nativeFiles ?? []).length > 0)) {
    const android = [
      '<manifest xmlns:android="http://schemas.android.com/apk/res/android">',
      '    <uses-permission android:name="android.permission.INTERNET"/>',
      ...(permissions.includes("camera") ? ['    <uses-permission android:name="android.permission.CAMERA"/>'] : []),
      ...(permissions.includes("networkState") ? ['    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE"/>'] : []),
      ...(permissions.includes("wifi") ? ['    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE"/>'] : []),
      ...(permissions.includes("bluetooth") ? ['    <uses-permission android:name="android.permission.BLUETOOTH"/>'] : []),
      ...(permissions.includes("bluetoothScan") ? ['    <uses-permission android:name="android.permission.BLUETOOTH_SCAN"/>'] : []),
      ...(permissions.includes("bluetoothConnect") ? ['    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT"/>'] : []),
      ...(permissions.includes("nfc") ? ['    <uses-permission android:name="android.permission.NFC"/>'] : []),
      ...(permissions.includes("nearbyDevices") ? ['    <uses-permission android:name="android.permission.NEARBY_WIFI_DEVICES"/>'] : []),
      ...(permissions.includes("locationBackground") ? ['    <uses-permission android:name="android.permission.ACCESS_BACKGROUND_LOCATION"/>'] : []),
      ...(permissions.includes("calendar") ? ['    <uses-permission android:name="android.permission.READ_CALENDAR"/>'] : []),
      ...(permissions.includes("sms") ? ['    <uses-permission android:name="android.permission.RECEIVE_SMS"/>'] : []),
      ...(permissions.includes("phone") ? ['    <uses-permission android:name="android.permission.READ_PHONE_STATE"/>'] : []),
      ...(permissions.includes("callLog") ? ['    <uses-permission android:name="android.permission.READ_CALL_LOG"/>'] : []),
      ...(permissions.includes("vibrate") ? ['    <uses-permission android:name="android.permission.VIBRATE"/>'] : []),
      ...(permissions.includes("bodySensors") ? ['    <uses-permission android:name="android.permission.BODY_SENSORS"/>'] : []),
      ...(permissions.includes("activityRecognition") ? ['    <uses-permission android:name="android.permission.ACTIVITY_RECOGNITION"/>'] : []),
      ...(permissions.includes("usb") ? ['    <uses-permission android:name="android.permission.USB_PERMISSION"/>'] : []),
      ...(permissions.includes("foregroundService") ? ['    <uses-permission android:name="android.permission.FOREGROUND_SERVICE"/>'] : []),
      ...(permissions.includes("photos") ? ['    <uses-permission android:name="android.permission.READ_MEDIA_IMAGES"/>'] : []),
      ...(permissions.includes("location") ? ['    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION"/>'] : []),
      ...(permissions.includes("notification") ? ['    <uses-permission android:name="android.permission.POST_NOTIFICATIONS"/>'] : []),
      ...(permissions.includes("microphone") ? ['    <uses-permission android:name="android.permission.RECORD_AUDIO"/>'] : []),
      ...(permissions.includes("contacts") ? ['    <uses-permission android:name="android.permission.READ_CONTACTS"/>'] : []),
      ...(permissions.includes("storage") ? ['    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE"/>'] : []),
      ...(permissions.includes("biometric") ? ['    <uses-permission android:name="android.permission.USE_BIOMETRIC"/>'] : []),
      `    <application android:label="${doc.name.replace(/"/g, "")}"/>`,
      "</manifest>",
      "",
    ];
    out.push({ path: "android/app/src/main/AndroidManifest.xml", content: android.join("\n") });
    const plist = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0">',
      "<dict>",
      ...(mobile.appId ? ["  <key>CFBundleIdentifier</key>", `  <string>${mobile.appId}</string>`] : []),
      ...(permissions.includes("camera") ? ["  <key>NSCameraUsageDescription</key>", `  <string>${descriptions.camera}</string>`] : []),
      ...(permissions.includes("photos") ? ["  <key>NSPhotoLibraryUsageDescription</key>", `  <string>${descriptions.photos}</string>`] : []),
      ...(permissions.includes("location") ? ["  <key>NSLocationWhenInUseUsageDescription</key>", `  <string>${descriptions.location}</string>`] : []),
      ...(permissions.includes("microphone") ? ["  <key>NSMicrophoneUsageDescription</key>", `  <string>${descriptions.microphone}</string>`] : []),
      ...(permissions.includes("contacts") ? ["  <key>NSContactsUsageDescription</key>", `  <string>${descriptions.contacts}</string>`] : []),
      ...(permissions.includes("biometric") ? ["  <key>NSFaceIDUsageDescription</key>", `  <string>${descriptions.biometric}</string>`] : []),
      "</dict>",
      "</plist>",
      "",
    ];
    out.push({ path: "ios/Runner/Info.plist", content: plist.join("\n") });
  }
  for (const file of mobile.nativeFiles ?? []) out.push({ path: file.path, content: `${file.content}\n` });
  return out;
}

/** `lib/main.dart`: loads persisted variables before `runApp`, and swaps Flutter's red build-error widget for the error screen in release. */
/** Collects the literal user-facing strings of the design into an English ARB skeleton for translators. */
function arbFiles(doc: ProjectDocument): ExportFile[] {
  const entries: Record<string, string> = { "@@locale": "en" };
  const used = new Set<string>();
  const keyFor = (text: string): string => {
    const base = text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).map((w, i) => (i === 0 ? w : w[0].toUpperCase() + w.slice(1))).join("").replace(/^[^a-z]+/, "").slice(0, 48) || "text";
    let key = base;
    for (let i = 2; used.has(key); i += 1) key = `${base}${i}`;
    used.add(key);
    return key;
  };
  const textKeys = new Set(["text", "labelText", "hintText", "helperText", "errorText", "title", "message", "label", "tooltip", "loadingText", "errorText", "buttonLabel", "confirmLabel", "cancelLabel"]);
  const visit = (node: WidgetNode) => {
    if (node.type === "Unsupported") return;
    for (const [key, value] of Object.entries(node.props)) {
      if (textKeys.has(key) && typeof value === "string" && value.trim() !== "" && !value.includes("{{")) entries[keyFor(value)] = value;
    }
    for (const child of node.children ?? []) visit(child);
  };
  for (const screen of doc.screens) visit(screen.root);
  for (const component of doc.components) visit(component.root);
  const result: ExportFile[] = [{ path: "lib/l10n/app_en.arb", content: `${JSON.stringify(entries, null, 2)}\n` }];
  for (const locale of doc.l10n?.locales ?? []) {
    if (locale === "en") continue;
    const translated: Record<string, string> = { "@@locale": locale };
    for (const entry of doc.l10n?.entries ?? []) translated[entry.key] = entry.values[locale] ?? entry.values.en ?? "";
    if (Object.keys(translated).length === 1) Object.assign(translated, entries);
    result.push({ path: `lib/l10n/app_${locale}.arb`, content: `${JSON.stringify(translated, null, 2)}\n` });
  }
  return result;
}

function generateMainFile(doc: ProjectDocument, ctx: Ctx, screenNames: Map<string, string>): ExportFile {
  const errorId = doc.routing?.errorScreenId;
  const errorClass = errorId ? screenNames.get(errorId) : undefined;
  const persisted = hasPersistedState(doc);
  const supabase = supabaseConnection(doc);
  const firebase = firebaseInUse(doc);
  const notifications = hasDeviceBlock(doc, "localNotification");
  const local = [
    "app.dart",
    ...(notifications ? ["shared/notifications.dart"] : []),
    ...(firebase ? ["shared/firebase.dart"] : []),
    ...(supabase ? ["env.dart"] : []),
    ...(errorClass && errorId ? [relativeImport("lib/main.dart", ctx.screenPaths.get(errorId) ?? "")] : ["shared/error_boundary.dart"]),
    ...(persisted ? ["shared/state/persistence.dart"] : []),
  ].sort();
  const lines = [
    ...(errorClass ? ["import 'package:flutter/foundation.dart' show kReleaseMode;"] : []),
    `import '${MATERIAL_IMPORT}';`,
    ...(supabase ? ["import 'package:supabase_flutter/supabase_flutter.dart';"] : []),
    "",
    ...local.map((i) => `import '${i}';`),
    "",
  ];
  if (!errorClass) lines.push("  // A friendly fallback when a widget build throws in release mode.");
  if (errorClass && !persisted && !supabase && !firebase && !notifications) lines.push("void main() => runApp(const App());");
  else {
    lines.push(persisted || supabase || firebase || notifications ? "Future<void> main() async {" : "void main() {", "  WidgetsFlutterBinding.ensureInitialized();");
    if (firebase) lines.push("  await initStudioFirebase();");
    if (notifications) lines.push("  await initStudioNotifications();");
    if (!errorClass) lines.push("  ErrorWidget.builder = (details) => appErrorWidget(details);");
    if (supabase) lines.push(`  await Supabase.initialize(url: ${printExpr(dartString(supabase.baseUrl), 0, 0)}, publishableKey: Env.${supabaseEnvField(supabase)});`);
    if (persisted) lines.push("  await Persistence.load();");
    if (errorClass) lines.push("  // Release builds show the app's error screen instead of the red build-error widget.", `  if (kReleaseMode) ErrorWidget.builder = (FlutterErrorDetails details) => const ${errorClass}();`);
    lines.push("  runApp(const App());", "}");
  }
  return { path: "lib/main.dart", content: `${lines.join("\n")}\n` };
}

function generateThemeFile(theme: NonNullable<ProjectDocument["theme"]["app"]>): ExportFile {
  const darkSeed = theme.dark?.seedColor;
  const lines = [
    `import '${MATERIAL_IMPORT}';`,
    "",
    "/// App-level Material theme: a seed color per mode, with single color roles replaced where the design asks for it.",
    "abstract final class AppTheme {",
    `  static const Color seedColor = ${printExpr(dartColorLiteral(theme.seedColor), 2, 2 + "static const Color seedColor = ".length)};`,
    ...(darkSeed ? [`  static const Color darkSeedColor = ${printExpr(dartColorLiteral(darkSeed), 2, 2 + "static const Color darkSeedColor = ".length)};`] : []),
    `  static const ThemeMode themeMode = ThemeMode.${theme.themeMode};`,
    "",
    `  static ThemeData light() => _build(ColorScheme.fromSeed(seedColor: seedColor, brightness: Brightness.light)${roleOverridesDart(theme.lightOverrides)});`,
    `  static ThemeData dark() => _build(ColorScheme.fromSeed(seedColor: ${darkSeed ? "darkSeedColor" : "seedColor"}, brightness: Brightness.dark)${roleOverridesDart(theme.dark?.overrides)});`,
    "",
    "  static ThemeData _build(ColorScheme colorScheme) => ThemeData(",
    `        useMaterial3: ${theme.useMaterial3},`,
    "        colorScheme: colorScheme,",
    ...(theme.fontFamily ? [`        fontFamily: ${printExpr(dartString(theme.fontFamily), 8, 8 + "fontFamily: ".length)},`] : []),
    "      );",
    "}",
    "",
  ];
  return { path: THEME_PATH, content: lines.join("\n") };
}

const DART_RESERVED_PACKAGE_NAMES = new Set(["assert", "break", "case", "catch", "class", "const", "continue", "default", "do", "else", "enum", "extends", "false", "final", "finally", "for", "if", "in", "is", "new", "null", "rethrow", "return", "super", "switch", "this", "throw", "true", "try", "var", "void", "while", "with", "test", "flutter"]);

/** A valid pub package name (lowercase, digits, underscores, starts with a letter, not a Dart keyword). */
export function dartPackageName(projectName: string): string {
  let name = toSnakeCase(projectName).replace(/[^a-z0-9_]/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "");
  if (!/^[a-z]/.test(name)) name = `app_${name}`.replace(/_$/, "");
  if (DART_RESERVED_PACKAGE_NAMES.has(name)) name = `${name}_app`;
  return name;
}

/** Oldest Flutter that runs the export: 3.27 for Row/Column `spacing`, or what the newest widget needs. */
function minFlutter(ctx: Ctx): string {
  const base = ctx.options.spacing === "parameter" ? 3.27 : 3.1;
  const v = Math.max(base, ctx.needsFlutter);
  return v.toFixed(2);
}

/** Dart SDK shipped with a Flutter version (the pubspec constraint). */
const DART_FOR_FLUTTER: [number, string][] = [[3.32, "3.8.0"], [3.27, "3.6.0"], [3.1, "3.0.0"]];

/** Constraints for packages whose API the generated code depends on; the others are `any` unless the Packages panel pins a version. */
const PACKAGE_CONSTRAINTS: Readonly<Record<string, string>> = { supabase_flutter: "^2.15.0" };

function generatePubspec(doc: ProjectDocument, withRouter: boolean, hasAssets: boolean, flutterMin: string, withState: boolean, extraPackages: readonly string[]): ExportFile {
  const declared = new Map(dependenciesOf(doc).map((d) => [d.name, d.version.trim()]));
  const sdk = DART_FOR_FLUTTER.find(([f]) => Number(flutterMin) >= f)?.[1] ?? "3.0.0";
  const lines = [
    `name: ${dartPackageName(doc.name)}`,
    `description: ${printExpr(dartString(`${doc.name} (generated by ${GENERATOR})`), 0, 13)}`,
    "publish_to: none",
    `version: ${doc.mobile?.version ?? "1.0.0"}+1`,
    "",
    "environment:",
    // Row/Column `spacing` needs Flutter 3.27 (Dart 3.6); RadioGroup needs 3.32 (Dart 3.8); the sizedBox fallback works from 3.10 (Dart 3.0).
    `  sdk: ">=${sdk} <4.0.0"`,
    "",
    "dependencies:",
    "  flutter:",
    "    sdk: flutter",
    ...(withState ? ["  flutter_riverpod: ^3.0.0"] : []),
    ...(withRouter ? ["  go_router: ^14.6.0"] : []),
    ...[...new Set([...declared.keys(), ...extraPackages])].sort().map((p) => `  ${p}: ${declared.get(p) ?? PACKAGE_CONSTRAINTS[p] ?? "any"}`),
    "",
    "dev_dependencies:",
    "  flutter_test:",
    "    sdk: flutter",
    // `flutter create .` adds an analysis_options.yaml that includes this package.
    "  flutter_lints: ^5.0.0",
    "",
    "flutter:",
    "  uses-material-design: true",
    ...(hasAssets ? ["  assets:", "    - assets/images/"] : []),
    "",
  ];
  return { path: "pubspec.yaml", content: lines.join("\n") };
}

function generateAppFile(doc: ProjectDocument, ctx: Ctx, withRouter: boolean, screenNames: Map<string, string>, withState: boolean): ExportFile {
  const theme = doc.theme.app;
  const home = doc.screens[0];
  const modeVar = withState && theme?.themeModeVariableId ? getVariable(doc, theme.themeModeVariableId) : undefined;
  const guarded = withState && withRouter && guardsOf(doc).length > 0;
  const needsRef = Boolean(modeVar) || guarded; // `ref.watch` for the dark-mode variable and/or the guarded router
  const imports = [
    relativeImport(APP_PATH, withRouter ? ROUTER_PATH : (ctx.screenPaths.get(home.id) ?? "")),
    ...(theme ? [relativeImport(APP_PATH, THEME_PATH)] : []),
    ...(modeVar ? [relativeImport(APP_PATH, SHARED_STATE_PATH)] : []),
  ].sort();
  const args = [
    `      title: ${printExpr(dartString(doc.name), 6, 6 + "title: ".length)},`,
    ...(theme ? ["      theme: AppTheme.light(),", "      darkTheme: AppTheme.dark(),", modeVar ? `      themeMode: ref.watch(${providerName(modeVar)}) ? ThemeMode.dark : ThemeMode.light,` : ctx.options.run?.brightness ? `      themeMode: ThemeMode.${ctx.options.run.brightness},` : "      themeMode: AppTheme.themeMode,"] : []),
    ...(ctx.options.run
      ? [
          "      debugShowCheckedModeBanner: false,",
          // Local Run draws a status bar and home indicator around the app: report them as padding so `SafeArea` matches the canvas.
          `      builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(padding: const EdgeInsets.only(top: ${ctx.options.run.insets.top}, bottom: ${ctx.options.run.insets.bottom}), viewPadding: const EdgeInsets.only(top: ${ctx.options.run.insets.top}, bottom: ${ctx.options.run.insets.bottom})), child: child!),`,
        ]
      : []),
    withRouter ? (guarded ? "      routerConfig: ref.watch(routerProvider)," : "      routerConfig: appRouter,") : `      home: const ${screenNames.get(home.id)}(),`,
  ];
  const content = [
    `import '${MATERIAL_IMPORT}';`,
    ...(withState ? [`import '${RIVERPOD_IMPORT}';`] : []),
    "",
    ...imports.map((i) => `import '${i}';`),
    "",
    "/// Root widget. Use it from `main()`: `runApp(const App());`",
    "class App extends StatelessWidget {",
    "  const App({super.key});",
    "",
    "  @override",
    "  Widget build(BuildContext context) {",
    ...(needsRef
      ? ["    return ProviderScope(", "      child: Consumer(", `        builder: (context, ref, _) => MaterialApp${withRouter ? ".router" : ""}(`, ...args.map((a) => `    ${a}`), "        ),", "      ),", "    );"]
      : withState
      ? ["    return ProviderScope(", `      child: MaterialApp${withRouter ? ".router" : ""}(`, ...args.map((a) => `  ${a}`), "      ),", "    );"]
      : [`    return MaterialApp${withRouter ? ".router" : ""}(`, ...args, "    );"]),
    "  }",
    "}",
    "",
  ].join("\n");
  return { path: APP_PATH, content };
}

/** Re-indents a function body to two spaces: common indentation removed, blank edges trimmed. */
function indentBody(body: string): string[] {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length && lines[0].trim() === "") lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
  const margin = Math.min(...lines.filter((l) => l.trim() !== "").map((l) => /^\s*/.exec(l)?.[0].length ?? 0), Infinity);
  return lines.map((l) => (l.trim() === "" ? "" : `  ${l.slice(Number.isFinite(margin) ? margin : 0).trimEnd()}`));
}

/** Packages a function imports (`package:http/…` → `http`), without the ones the project already declares. */
function importedPackages(doc: ProjectDocument): string[] {
  const own = dartPackageName(doc.name);
  const found = new Set<string>();
  for (const f of [...functionsOf(doc), ...customWidgetsOf(doc)]) {
    for (const uri of f.imports ?? []) {
      const m = /^package:([a-z][a-z0-9_]*)\//.exec(uri);
      if (m && !["flutter", "flutter_test", "flutter_riverpod", "go_router", own].includes(m[1])) found.add(m[1]);
    }
  }
  return [...found].sort();
}

/**
 * One actions file per feature (plus `shared_actions.dart`): every called function, with its Dart body when the project
 * defines one (a TODO stub otherwise). A defined function nobody calls is exported to the shared file so its body is never lost.
 */
function generateActionFiles(doc: ProjectDocument, ctx: Ctx): ExportFile[] {
  const defs = new Map(functionsOf(doc).map((f) => [f.name, f]));
  const byFile = new Map<string, string[]>();
  const place = (name: string, path: string) => byFile.set(path, [...(byFile.get(path) ?? []), name]);
  for (const name of ctx.actionStubs.keys()) place(name, actionsPathOf(ctx.homes.get(name), ctx));
  for (const f of functionsOf(doc)) {
    if (ctx.actionStubs.has(f.name)) continue;
    ctx.actionStubs.set(f.name, (f.params ?? []).map((p) => `${functionDartType(p.type, p.nullable)} ${p.name}`).join(", "));
    ctx.actionReturns.set(f.name, !f.returns ? "void" : functionDartType(f.returns, f.returnsNullable));
    place(f.name, SHARED_ACTIONS_PATH);
    ctx.diagnostics.push({ severity: "info", code: "codegen/function-unused", message: `Function "${f.name}" is not called by any action; exported to ${SHARED_ACTIONS_PATH}.` });
  }
  const files: ExportFile[] = [];
  for (const [path, names] of [...byFile].sort(([a], [b]) => a.localeCompare(b))) {
    const own = [...ctx.features.values()].map((f) => featureActionsPath(f)).includes(path) ? path.replace("actions.dart", "state.dart") : null;
    const bodies = names.sort().map((n) => defs.get(n)?.body ?? "").join("\n");
    const stateImports = [SHARED_STATE_PATH, ...(own ? [own] : [])].filter((state) => declaredStateNames(doc, ctx.features, state, ctx.componentStates).some((id) => new RegExp(`\\b${id}\\b`).test(bodies)));
    const userImports = [...new Set(names.flatMap((n) => defs.get(n)?.imports ?? []))].sort();
    const header = [...userImports.map((u) => `import '${u}';`), `import '${RIVERPOD_IMPORT}';`].sort();
    const relative = stateImports.map((t) => `import '${relativeImport(path, t)}';`).sort();
    const lines = ["// Functions called by widget actions. Written in Flutter UI Studio (Logic tab); exported with the project.", "", ...header, ...(relative.length ? ["", ...relative] : []), ""];
    for (const name of names.sort()) {
      const signature = ["WidgetRef ref", ctx.actionStubs.get(name) ?? ""].filter(Boolean).join(", ");
      const def = defs.get(name);
      const returns = ctx.actionReturns.get(name) ?? "void";
      // A stub returns the type's default so the generated code compiles until the body is written.
      const inner = /^(?:Future<)?(String|int|double|bool)>?$/.exec(returns)?.[1] as keyof typeof DART_DEFAULT | undefined;
      // A body that is only comments (the default one) gets the same default return, so a typed function compiles until it is written.
      const commentsOnly = !def || def.body.split("\n").every((l) => l.trim() === "" || l.trim().startsWith("//"));
      const body = [...(def ? indentBody(def.body) : [`  // TODO: implement ${name}`]), ...(commentsOnly && inner ? [`  return ${DART_DEFAULT[inner]};`] : [])];
      const docLines = (def?.doc ?? "").split("\n").filter((l) => l.trim() !== "").map((l) => `/// ${l.trim()}`);
      lines.push(...docLines, `${returns} ${name}(${signature})${returns.startsWith("Future<") ? " async" : ""} {`, ...body, "}", "");
    }
    files.push({ path, content: lines.join("\n") });
  }
  return files;
}

function generateTokensFile(doc: ProjectDocument, ctx: Ctx): ExportFile {
  ctx.constOnly = true;
  const lines = [`import '${MATERIAL_IMPORT}';`, ""];
  if (doc.theme.colors.length) {
    lines.push("abstract final class AppColors {");
    for (const t of doc.theme.colors) {
      const name = ctx.tokens.colors.get(t.id);
      if (t.darkValue) {
        lines.push(
          `  /// Follows the theme: \`${t.value}\` in light, \`${t.darkValue}\` in dark.`,
          `  static Color ${name}(BuildContext context) => Theme.of(context).brightness == Brightness.dark ? ${printExpr(dartColorLiteral(t.darkValue), 2, 2)} : ${printExpr(dartColorLiteral(t.value), 2, 2)};`,
        );
      } else lines.push(`  static const Color ${name} = ${printExpr(dartColorLiteral(t.value), 2, 2)};`);
    }
    lines.push("}", "");
  }
  if (doc.theme.textStyles.length) {
    lines.push("abstract final class AppTextStyles {");
    for (const t of doc.theme.textStyles) {
      const args = textStyleArgs(t.style, ctx, t.id);
      const expr = printExpr(call("TextStyle", args), 2, 2 + `static const TextStyle ${ctx.tokens.textStyles.get(t.id)} = `.length);
      lines.push(`  static const TextStyle ${ctx.tokens.textStyles.get(t.id)} = ${expr};`);
    }
    lines.push("}", "");
  }
  ctx.constOnly = false;
  return { path: TOKENS_PATH, content: lines.join("\n") };
}

/** Pure: same document + options always yields byte-identical output. */
export function generateDart(doc: ProjectDocument, options: GenerateOptions = {}): GenerateResult {
  const diagnostics: Diagnostic[] = validateInvariants(doc).map((i) => ({
    severity: "error" as const,
    code: "document/invalid",
    message: `${i.path}: ${i.message}`,
  }));
  const names = uniqueClassNames(doc);
  const stubNames = callNames(doc);
  const features = featureNames(names.screens);
  const screenPaths = new Map(doc.screens.map((s) => [s.id, screenPath(features.get(s.id) ?? "screen", names.screens.get(s.id) ?? "Screen")]));
  const componentPaths = new Map([
    ...doc.components.map((c): [string, string] => [c.id, componentPath(names.components.get(c.id) ?? "Component")]),
    ...customWidgetsOf(doc).map((w): [string, string] => [w.id, customWidgetPath(names.components.get(w.id) ?? w.name)]),
  ]);
  const componentStates = new Map(doc.components.map((c) => [c.id, componentStatePath(names.components.get(c.id) ?? "Component")]));
  const ctx: Ctx = {
    doc,
    options: { spacing: options.spacing ?? "parameter", project: options.project ?? false, previewAssets: options.previewAssets ?? {}, previewMocks: options.previewMocks === true, run: options.run },
    tokens: buildTokenNames(doc),
    diagnostics,
    screenId: "",
    componentId: undefined,
    usesTokens: false,
    constOnly: false,
    dataDecls: [],
    rowScope: null,
    rowDepth: 0,
    screenParams: new Set(),
    needsFlutter: 0,
    usesConvert: false,
    slots: new Map(),
    usedComponents: new Set(),
    usesRouter: false,
    flowImports: new Set(),
    flowPackages: new Set(),
    usesJson: false,
      usesResponsive: false,
      usesAnimations: false,
    flowGen: null,
    flowScope: null,
    usesForm: false,
    usesSyncedText: false,
    usesSupabaseStreams: false,
    usesStreams: false,
    eventWriters: new Map(),
    routes: routePaths(doc, names.screens),
    routerUsed: false,
    assetPaths: assetPaths(doc),
    assetsUsed: new Set(),
    actionFiles: new Set(),
    usesState: false,
    watchedVariables: new Set(),
    stateFiles: new Set(),
    componentStates,
    usesComponentScope: false,
    currentPath: "",
    features,
    screenPaths,
    componentPaths,
    homes: functionHomes(doc),
    actionStubs: new Map(),
    actionReturns: new Map(),
    flowMethods: [],
    flowCount: 0,
    flowNames: new Set(),
    readMode: "watch",
    classNames: names.components,
    params: new Map(doc.components.map((c) => [c.id, buildParams(c, stubNames)])),
    bindings: null,
  };

  const files: ExportFile[] = doc.screens.map((s) => generateScreenFile(s, names.screens.get(s.id) ?? "Screen", ctx));
  const componentFiles = doc.components.map((c) =>
    generateComponentFile(c, names.components.get(c.id) ?? "Component", ctx.params.get(c.id) ?? [], ctx),
  );
  files.push(...componentFiles);
  for (const w of customWidgetsOf(doc)) files.push(generateCustomWidgetFile(w, names.components.get(w.id) ?? w.name, componentPaths.get(w.id) ?? customWidgetPath(w.name)));

  const hasTokens = doc.theme.colors.length > 0 || doc.theme.textStyles.length > 0;
  if (hasTokens) files.push(generateTokensFile(doc, ctx));
  const stateFiles = generateStateFiles(doc, features, componentStates);
  files.push(...stateFiles);
  const actionFiles = generateActionFiles(doc, ctx);
  files.push(...actionFiles);
  // Riverpod 3 needs Dart 3.8 (Flutter 3.32). Functions take a `WidgetRef`, so they need it too.
  const hasState = stateFiles.length > 0 || actionFiles.length > 0 || guardsOf(doc).length > 0; // guards live in a provider
  if (hasState) ctx.needsFlutter = Math.max(ctx.needsFlutter, 3.32);
  if (hasPersistedState(doc)) ctx.flowPackages.add("flutter_secure_storage");
  if (connectionsOf(doc).some((c) => c.kind !== "supabase")) ctx.flowPackages.add("http");
  if (supabaseConnection(doc)) ctx.flowPackages.add("supabase_flutter");
  files.push(...generateApiFiles(doc, options));
  if (ctx.usesJson) files.push(jsonUtilFile());
  if (ctx.usesSyncedText) files.push(syncedTextFile());
  if (ctx.usesSupabaseStreams) files.push(supabaseStreamsFile());
  if (ctx.usesStreams) files.push(streamsFile());
  if (ctx.flowPackages.has("shared_preferences")) files.push(offlineCacheFile());
  if (supabaseConnection(doc)) {
    files.push({
      path: "lib/shared/auth_session.dart",
      content: [
        "import 'package:supabase_flutter/supabase_flutter.dart';",
        "",
        "/// Session helpers for the app's Supabase connection. The SDK persists the session on the device.",
        "bool get isSignedIn => Supabase.instance.client.auth.currentSession != null;",
        "Stream<bool> get authStateChanges => Supabase.instance.client.auth.onAuthStateChange.map((event) => event.session != null);",
        "Future<void> signOutNow() => Supabase.instance.client.auth.signOut();",
        "",
      ].join("\n"),
    });
  }
  const extraPackages = [...new Set([...importedPackages(doc), ...ctx.flowPackages, ...(connectionsOf(doc).some((c) => c.kind === "websocket") ? ["web_socket_channel"] : [])])].sort();
  const withRouter = doc.screens.length > 1 || ctx.routerUsed;
  if (withRouter) files.push(generateRouterFile(doc, ctx, names.screens));
  if (doc.theme.app) files.push(generateThemeFile(doc.theme.app));
  if (withRouter || doc.theme.app || hasState || ctx.options.project) files.push(generateAppFile(doc, ctx, withRouter, names.screens, hasState));
  if (ctx.options.project) {
    files.push(
      generateMainFile(doc, ctx, names.screens),
      generatePubspec(doc, withRouter, ctx.assetsUsed.size > 0, minFlutter(ctx), hasState, extraPackages),
      ...arbFiles(doc),
      ...mobileFiles(doc),
      {
        path: "lib/flavors.dart",
        content: [
          "/// Build variants selected with `--dart-define=FLAVOR=dev|staging|prod`.",
          "enum AppFlavor { dev, staging, prod }",
          "",
          "AppFlavor get currentFlavor {",
          "  switch (const String.fromEnvironment('FLAVOR', defaultValue: 'prod')) {",
          "    case 'dev': return AppFlavor.dev;",
          "    case 'staging': return AppFlavor.staging;",
          "    default: return AppFlavor.prod;",
          "  }",
          "}",
          "",
        ].join("\n"),
      },
      { path: "lib/shared/error_boundary.dart", content: ["import 'package:flutter/foundation.dart';", "import 'package:flutter/material.dart';", "", "/// Last-resort UI when a widget build throws and no error screen is configured.", "Widget appErrorWidget(FlutterErrorDetails details) {", "  if (kDebugMode) FlutterError.dumpErrorToConsole(details);", "  return const Directionality(", "    textDirection: TextDirection.ltr,", "    child: Center(child: Text('Something went wrong')),", "  );", "}", ""].join("\n") },
      ...(ctx.usesResponsive ? [{ path: RESPONSIVE_PATH, content: RESPONSIVE_CONTENT }] : []),
      ...(ctx.usesAnimations ? [{ path: ANIMATIONS_PATH, content: ANIMATIONS_CONTENT }] : []),
      ...(hasDeviceBlock(doc, "localNotification") ? [{ path: DEVICE_NOTIFICATIONS_PATH, content: [
        "import 'package:flutter_local_notifications/flutter_local_notifications.dart';",
        "",
        "final FlutterLocalNotificationsPlugin _notifications = FlutterLocalNotificationsPlugin();",
        "",
        "Future<void> initStudioNotifications() async {",
        "  await _notifications.initialize(",
        "    settings: const InitializationSettings(",
        "      android: AndroidInitializationSettings('@mipmap/ic_launcher'),",
        "      iOS: DarwinInitializationSettings(),",
        "    ),",
        "  );",
        "}",
        "",
        "Future<void> showStudioNotification(String title, String body) async {",
        "  await _notifications.show(",
        "    id: 0,",
        "    title: title,",
        "    body: body,",
        "    notificationDetails: const NotificationDetails(",
        "      android: AndroidNotificationDetails('studio', 'Studio', importance: Importance.defaultImportance),",
        "      iOS: DarwinNotificationDetails(),",
        "    ),",
        "  );",
        "}",
        "",
      ].join("\n") }] : []),
      ...(firebaseInUse(doc) ? [{ path: "lib/shared/firebase.dart", content: [
        "import 'package:firebase_core/firebase_core.dart';",
        "",
        "/// Firebase is configured at build/run time with --dart-define; no secrets are stored in the project file.",
        "Future<void> initStudioFirebase() async {",
        "  await Firebase.initializeApp(",
        "    options: FirebaseOptions(",
        "      apiKey: const String.fromEnvironment('FIREBASE_API_KEY'),",
        "      appId: const String.fromEnvironment('FIREBASE_APP_ID'),",
        "      messagingSenderId: const String.fromEnvironment('FIREBASE_MESSAGING_SENDER_ID'),",
        "      projectId: const String.fromEnvironment('FIREBASE_PROJECT_ID'),",
        "    ),",
        "  );",
        "}",
        "",
      ].join("\n") }] : []),
      // Present so that `flutter create .` does not add its counter-app test, which would not compile against this app.
      {
        path: "test/widget_test.dart",
        content: `import 'package:flutter/material.dart';\nimport 'package:flutter_test/flutter_test.dart';\nimport 'package:${dartPackageName(doc.name)}/app.dart';\n\nvoid main() {\n  testWidgets('the first screen builds', (tester) async {\n    await tester.pumpWidget(const App());\n    await tester.pump();\n    // Layout overflows and image loading errors are design feedback, not test failures: consume them.\n    while (tester.takeException() != null) {}\n    expect(find.byType(Scaffold), findsWidgets);\n  });\n}\n`,
      },
      {
        path: "test/screens_test.dart",
        content: [
          "// One smoke test per screen. Add assertions on real widgets as the app grows.",
          "import 'package:flutter_test/flutter_test.dart';",
          `import 'package:${dartPackageName(doc.name)}/app.dart';`,
          "",
          "void main() {",
          ...doc.screens.flatMap((screen) => [
            `  testWidgets('${screen.name.replace(/'/g, "\'")} renders without throwing', (tester) async {`,
            "    await tester.pumpWidget(const App());",
            "    await tester.pump();",
            "    while (tester.takeException() != null) {}",
            "  });",
          ]),
          "}",
          "",
        ].join("\n"),
      },
    );
  }

  const assets: AssetExport[] = doc.assets.filter((a) => ctx.assetsUsed.has(a.id)).map((a) => ({ assetId: a.id, path: ctx.assetPaths.get(a.id) ?? "", mimeType: a.mimeType }));
  const manifest = {
    generator: GENERATOR,
    project: doc.name,
    minFlutterVersion: minFlutter(ctx),
    dependencies: { flutter: "sdk", packages: [...(hasState ? ["flutter_riverpod"] : []), ...(withRouter ? ["go_router"] : []), ...extraPackages] },
    files: files.map((f) => f.path),
    screens: doc.screens.map((s) => ({ name: s.name, class: names.screens.get(s.id), file: screenPaths.get(s.id) })),
    assets: assets.map((a) => ({ id: a.assetId, path: a.path, mimeType: a.mimeType })),
    routes: withRouter ? doc.screens.map((s) => ({ path: ctx.routes.get(s.id), class: names.screens.get(s.id) })) : [],
    actions: [...ctx.actionStubs].sort(([a], [b]) => a.localeCompare(b)).map(([name, signature]) => ({ name, signature: `${ctx.actionReturns.get(name) ?? "void"} ${name}(${["WidgetRef ref", signature].filter(Boolean).join(", ")})`, file: actionsPathOf(ctx.homes.get(name), ctx) })),
    components: doc.components.map((c) => ({
      name: c.name,
      class: names.components.get(c.id),
      file: componentPaths.get(c.id),
      parameters: (ctx.params.get(c.id) ?? []).map((p) => ({ key: p.key, name: p.name, type: paramType(p) })),
      variants: (c.variants ?? []).map((v) => ({ key: v.key, name: v.name })),
    })),
  };
  files.push({ path: "flutter_ui_studio_manifest.json", content: `${JSON.stringify(manifest, null, 2)}\n` });
  files.push({ path: "README.md", content: readme(doc, names, manifest.minFlutterVersion, hasTokens, withRouter, assets.length > 0, ctx.options.project, hasState) });

  return { files, assets, diagnostics: ctx.diagnostics };
}

function readme(doc: ProjectDocument, names: ReturnType<typeof uniqueClassNames>, minFlutter: string, hasTokens: boolean, withRouter: boolean, hasAssets: boolean, project: boolean, hasState: boolean): string {
  const screens = doc.screens.map((s) => `- \`${names.screens.get(s.id)}\` — ${s.name}`).join("\n");
  const components = doc.components.map((c) => `- \`${names.components.get(c.id)}\` — ${c.name}`).join("\n");
  return [
    `# ${doc.name}`,
    "",
    project
      ? `Generated by ${GENERATOR}. This is a complete Flutter project minus the platform folders: run \`flutter create .\` once in this folder (it keeps these files), then \`flutter pub get\` and \`flutter run\`.`
      : `Generated by ${GENERATOR}. Copy the files under \`lib/\` into a Flutter project.`,
    "",
    "## Requirements",
    `- Flutter ${minFlutter} or newer (Material 3 buttons${minFlutter === "3.27" ? ", Row/Column \`spacing\`" : ""}).`,
    "- Dart 3 (for `abstract final class`).",
    hasState ? (project ? "- [`flutter_riverpod`](https://pub.dev/packages/flutter_riverpod) (declared in `pubspec.yaml`)." : "- [`flutter_riverpod`](https://pub.dev/packages/flutter_riverpod): run `flutter pub add flutter_riverpod`.") : "",
    withRouter ? (project ? "- [`go_router`](https://pub.dev/packages/go_router) (declared in `pubspec.yaml`)." : "- [`go_router`](https://pub.dev/packages/go_router): run `flutter pub add go_router`.") : "- No additional packages.",
    "",
    "## Structure",
    "`lib/core/` (theme, router), `lib/shared/` (reusable widgets, app state, shared actions) and one folder per screen under `lib/features/<screen>/` with `presentation/` (the screen) and `application/` (its state and actions).",
    "",
    "## Screens",
    screens,
    "",
    doc.components.length ? `## Components\n${components}\n\nReusable widgets are in \`lib/widgets/\`; their constructor parameters are the component's exposed properties.\n` : "",
    hasTokens ? "Theme tokens are in `lib/theme/app_tokens.dart`.\n" : "",
    "Every screen is wrapped in `Scaffold` + `SafeArea`. Widgets without an action have empty handlers (`() {}`).",
    withRouter || doc.theme.app ? "Start the app with `runApp(const App());` (`lib/app.dart`)." + (withRouter ? " Navigation uses go_router routes from `lib/router/app_router.dart`: the first screen is `/`." : "") + (doc.theme.app ? " The Material theme (`ColorScheme.fromSeed`) is in `lib/theme/app_theme.dart`." : "") : "",
    hasAssets ? (project ? "Images are in `assets/images/` and registered in `pubspec.yaml`." : "Images use `assets/images/` (copy that folder and register it in `pubspec.yaml`: `flutter:` → `assets:` → `- assets/images/`).") : "",
    hasState ? "State variables are Riverpod providers in `lib/shared/state/app_state.dart` (and `features/<screen>/application/<screen>_state.dart` for screen-scope ones); wrap your app in `ProviderScope` (`App` in `lib/app.dart` already does)." : "",
    "Functions called by actions are in `features/<screen>/application/<screen>_actions.dart` (or `lib/shared/actions/shared_actions.dart` when several screens or components call them). Their bodies are written in the studio; functions without one are `// TODO` stubs.",
    ...(connectionsOf(doc).some((c) => c.kind !== "supabase") ? [`REST connections are in \`lib/api.dart\` (${connectionsOf(doc).filter((c) => c.kind !== "supabase").map((c) => `\`${connectionClass(c)}\``).join(", ")}).`] : []),
    ...(supabaseConnection(doc) ? ["Supabase is initialised in `lib/main.dart` (`supabase_flutter`); the flow blocks use `Supabase.instance.client`."] : []),
    ...(connectionSecrets(doc).length > 0 ? [`Secret values (header tokens, the Supabase anon key) are read from \`--dart-define\` (\`lib/env.dart\`), never stored in the project: run with ${connectionSecrets(doc).map((s) => `\`--dart-define=${s.key}=...\``).join(" ")}.`] : []),
    "",
  ].join("\n");
}
