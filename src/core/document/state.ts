import { z } from "zod";
import type { ProjectDocument, ScreenDocument, WidgetNode } from "./types";
import { functionNameError } from "./values";

/** Typed app state. Variables are referenced by `id`; widgets bind to them, actions read and write them. */
export const STATE_VARIABLE_TYPES = ["string", "int", "double", "bool", "json"] as const;
export type StateVariableType = (typeof STATE_VARIABLE_TYPES)[number];
/** The types a flow can compute with (everything but `json`). */
export type ScalarType = Exclude<StateVariableType, "json">;

/** A `json` variable holds any decoded JSON (`Object?` in Dart); its `initial` is JSON text (`null`, `[]`, `{"a": 1}`). */
export type StateVariableValue = string | number | boolean;

const isJsonText = (value: unknown): boolean => {
  if (typeof value !== "string") return false;
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
};
/** `component`: one copy per instance of that component (like FlutterFlow component state). */
export type StateScope = { type: "app" } | { type: "screen"; screenId: string } | { type: "component"; componentId: string };
/** `persist`: the value is kept between launches in the device's secure storage (global variables only). */
export type StateVariable = { id: string; name: string; type: StateVariableType; initial: StateVariableValue; scope: StateScope; persist?: boolean };
export type StateDefinition = { variables: StateVariable[] };

/** Whether `value` is a valid value of `type` (`int` must be an integer; `double` accepts any finite number). */
export function valueMatchesType(type: StateVariableType, value: unknown): boolean {
  switch (type) {
    case "string":
      return typeof value === "string";
    case "bool":
      return typeof value === "boolean";
    case "int":
      return typeof value === "number" && Number.isInteger(value);
    case "double":
      return typeof value === "number" && Number.isFinite(value);
    case "json":
      return isJsonText(value);
  }
}

export const stateVariableSchema = z
  .strictObject({
    id: z.string().min(1),
    name: z.string().superRefine((name, ctx) => {
      const error = functionNameError(name);
      if (error) ctx.addIssue({ code: "custom", message: error });
    }),
    type: z.enum(STATE_VARIABLE_TYPES),
    initial: z.union([z.string(), z.number().finite(), z.boolean()]),
    persist: z.boolean().optional(),
    scope: z.discriminatedUnion("type", [z.strictObject({ type: z.literal("app") }), z.strictObject({ type: z.literal("screen"), screenId: z.string().min(1) }), z.strictObject({ type: z.literal("component"), componentId: z.string().min(1) })]),
  })
  .refine((v) => valueMatchesType(v.type, v.initial), { message: "initial value does not match the variable type", path: ["initial"] })
  .refine((v) => !v.persist || v.scope.type === "app", { message: "only global variables can be kept between launches", path: ["persist"] })
  .refine((v) => !v.persist || v.type !== "json", { message: "a JSON variable cannot be kept between launches", path: ["persist"] });

export const stateSchema = z.strictObject({ variables: z.array(stateVariableSchema) });

export const variableDartType = (type: StateVariableType): "String" | "int" | "double" | "bool" | "Object?" =>
  ({ string: "String", int: "int", double: "double", bool: "bool", json: "Object?" })[type] as "String" | "int" | "double" | "bool" | "Object?";

/** The variable type each bindable widget takes (`valueVariable`). */
export const BINDING_TYPES = { TextField: "string", Checkbox: "bool", Switch: "bool", Slider: "double", RadioGroup: "int" } as const satisfies Record<string, StateVariableType>;
export type BindableWidget = keyof typeof BINDING_TYPES;
export const isBindableWidget = (type: string): type is BindableWidget => type in BINDING_TYPES;

export const variablesOf = (doc: ProjectDocument): StateVariable[] => doc.state?.variables ?? [];
export const getVariable = (doc: ProjectDocument, id: string): StateVariable | undefined => variablesOf(doc).find((v) => v.id === id);

/* ------------------------------------------------------------ placeholders */

/** `{{state.name}}` in `Text.text` and `Button.label`; the `state.` prefix keeps it apart from list-item `{{field}}`s. */
/** `{{out.response}}` in a flow's texts: the result of an earlier call/HTTP step (`{{event}}` is the widget's event value). */
export const OUT_PLACEHOLDER_PATTERN = /\{\{\s*out\.([a-z][A-Za-z0-9]*)\s*\}\}/g;

export const STATE_PLACEHOLDER_PATTERN = /\{\{\s*state\.([a-z][A-Za-z0-9]*)\s*\}\}/g;

export function statePlaceholderNames(text: string): string[] {
  return [...text.matchAll(STATE_PLACEHOLDER_PATTERN)].map((m) => m[1]);
}

/** The state names a node displays through `{{state.x}}`. */
export function nodeStateNames(node: WidgetNode): string[] {
  const own = node.type === "Text" ? statePlaceholderNames(node.props.text) : node.type === "Button" ? statePlaceholderNames(node.props.label) : [];
  // Conditions and prop rules read `{{state.x}}` in their texts too.
  return [...own, ...conditionTexts(node).flatMap(statePlaceholderNames)];
}

/** Every text inside a node's visibility condition and prop rules (they can hold `{{state.x}}`). */
function conditionTexts(node: WidgetNode, out: string[] = []): string[] {
  const visit = (value: unknown): void => {
    if (typeof value === "string") out.push(value);
    else if (Array.isArray(value)) value.forEach(visit);
    else if (isRecord(value)) Object.values(value).forEach(visit);
  };
  visit(node.visibleWhen);
  visit(node.propRules);
  return out;
}

/* -------------------------------------------------------------------- uses */

export type VariableUse =
  | { kind: "binding"; variableId: string; widget: BindableWidget }
  | { kind: "set"; variableId: string; value: unknown }
  /** A flow `update` step (its type rules are checked with the rest of the flow). */
  | { kind: "update"; variableId: string }
  | { kind: "arg"; variableId: string }
  /** A step or list source that needs a `json` variable (Parse JSON target, Get from JSON source, list data source). */
  | { kind: "json"; variableId: string }
  /** A step that writes a plain value (Get from JSON target): not a `json` variable. */
  | { kind: "scalar"; variableId: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Every `set` action and variable argument found anywhere inside `value` (node props, scaffold, component overrides). */
export function actionVariableUses(value: unknown, out: VariableUse[] = []): VariableUse[] {
  if (Array.isArray(value)) value.forEach((v) => actionVariableUses(v, out));
  else if (isRecord(value)) {
    if (value.type === "set" && typeof value.variableId === "string") out.push({ kind: "set", variableId: value.variableId, value: value.value });
    if (value.type === "update" && typeof value.variableId === "string") out.push({ kind: "update", variableId: value.variableId });
    if (value.type === "setMany" && Array.isArray(value.changes)) for (const change of value.changes) actionVariableUses({ ...(isRecord(change) ? change : {}), type: "update" }, out);
    if (value.type === "streamListen" && typeof value.variableId === "string") out.push({ kind: "set", variableId: value.variableId, value: "" });
    if (value.type === "setAsync") for (const key of ["statusVariableId", "dataVariableId", "errorVariableId"]) if (typeof value[key] === "string") out.push(key === "dataVariableId" ? { kind: "json", variableId: value[key] as string } : { kind: "set", variableId: value[key] as string, value: "" });
    if (value.type === "forEach") {
      for (const key of ["listVariableId", "itemVariableId"]) if (typeof value[key] === "string") out.push({ kind: "json", variableId: value[key] as string });
      if (typeof value.indexVariableId === "string") out.push({ kind: "update", variableId: value.indexVariableId });
    }
    if ((value.type === "parseJson" || value.type === "jsonGet" || value.type === "supabaseTable" || value.type === "supabaseRpc" || value.type === "supabaseFunction" || value.type === "supabaseStream") && typeof value.variableId === "string") out.push({ kind: "json", variableId: value.variableId });
    if (value.type === "jsonGet" && typeof value.into === "string") out.push({ kind: "scalar", variableId: value.into });
    if (value.type === "supabaseStorage" && typeof value.into === "string") out.push({ kind: "scalar", variableId: value.into });
    if ((value.type === "http" || value.type === "endpoint") && Array.isArray(value.result)) for (const binding of value.result) if (isRecord(binding) && typeof binding.variableId === "string") out.push({ kind: "set", variableId: binding.variableId, value: binding.path });
    if (value.type === "supabaseUser") for (const key of ["idInto", "emailInto", "signedInInto"]) if (typeof value[key] === "string") out.push({ kind: "scalar", variableId: value[key] as string });
    // A `variable` operand: a call argument, a flow condition side, a value to write…
    if (value.type === "variable" && typeof value.variableId === "string") out.push({ kind: "arg", variableId: value.variableId });
    for (const v of Object.values(value)) actionVariableUses(v, out);
  }
  return out;
}

/** Variable ids a node uses: its binding plus the actions in its props. */
export function nodeVariableUses(node: WidgetNode): VariableUse[] {
  if (node.type === "Unsupported") return [];
  const uses = [...actionVariableUses(node.props), ...actionVariableUses(node.visibleWhen), ...actionVariableUses(node.propRules)];
  if (node.type === "ListView" || node.type === "GridView") {
    const source = node.props.data?.source;
    if (source) uses.push({ kind: "json", variableId: source.variableId });
  }
  if (isBindableWidget(node.type)) {
    const id = (node.props as { valueVariable?: string }).valueVariable;
    if (id) uses.push({ kind: "binding", variableId: id, widget: node.type });
  }
  return uses;
}

/** Where a use sits: inside a screen (sees app + that screen's variables) or inside a component (app + that component's). */
export type UseOwner = { screenId: string } | { componentId: string };

/** Why `use` is not valid in `owner`, or `null`. */
export function variableUseError(doc: ProjectDocument, use: VariableUse, owner: UseOwner): string | null {
  const variable = getVariable(doc, use.variableId);
  if (!variable) return `unknown variable "${use.variableId}"`;
  if (use.kind === "binding" && BINDING_TYPES[use.widget] !== variable.type) return `${use.widget} needs a ${BINDING_TYPES[use.widget]} variable, but "${variable.name}" is ${variable.type}`;
  if (use.kind === "json" && variable.type !== "json") return `"${variable.name}" is ${variable.type}, but this needs a JSON variable`;
  if (use.kind === "scalar" && variable.type === "json") return `"${variable.name}" is a JSON variable; Get from JSON writes a text, number or yes/no variable`;
  if (use.kind === "set" && variable.type === "json") return `"${variable.name}" is a JSON variable; fill it with a flow (Parse JSON)`;
  if (use.kind === "set" && !valueMatchesType(variable.type, use.value)) return `Setting "${variable.name}" needs ${variable.type === "int" ? "an" : "a"} ${variable.type} value`;
  if (variable.scope.type === "screen") {
    if ("componentId" in owner) return `"${variable.name}" is scoped to a screen; components can only use app-scope variables and their own`;
    if (owner.screenId !== variable.scope.screenId) return `"${variable.name}" is scoped to another screen`;
  }
  if (variable.scope.type === "component" && !("componentId" in owner && owner.componentId === variable.scope.componentId)) {
    return `"${variable.name}" belongs to a component; only that component can use it`;
  }
  return null;
}

/** Number of places that use the variable: bindings, `set` actions, call arguments and `{{state.name}}` texts. */
export function countVariableUses(doc: ProjectDocument, variable: StateVariable): number {
  let count = 0;
  const visit = (node: WidgetNode) => {
    count += nodeVariableUses(node).filter((u) => u.variableId === variable.id).length;
    count += nodeStateNames(node).filter((n) => n === variable.name).length;
  };
  const scan = (screen: ScreenDocument) => {
    const walk = (n: WidgetNode) => {
      visit(n);
      n.children.forEach(walk);
    };
    walk(screen.root);
    count += actionVariableUses(screen.scaffold).filter((u) => u.variableId === variable.id).length;
  };
  doc.screens.forEach(scan);
  const walkComponent = (n: WidgetNode) => {
    visit(n);
    n.children.forEach(walkComponent);
  };
  doc.components.forEach((c) => walkComponent(c.root));
  if (doc.theme.app?.themeModeVariableId === variable.id) count += 1; // the theme's dark-mode switch
  const inCondition = (c: import("./flow-model").Condition): number =>
    c.type === "not" ? inCondition(c.item) : c.type === "and" || c.type === "or" ? c.items.reduce((n, i) => n + inCondition(i), 0) : [c.left, c.right].filter((o) => o.type === "variable" && o.variableId === variable.id).length;
  for (const g of doc.routing?.guards ?? []) count += inCondition(g.condition); // route guards
  return count;
}

/** The first invalid variable use in the whole project (bindings, `set`, arguments, scope), or `null`. */
export function projectVariableError(doc: ProjectDocument): string | null {
  if (variablesOf(doc).length === 0) return null;
  const walk = (node: WidgetNode, owner: UseOwner): string | null => {
    for (const use of nodeVariableUses(node)) {
      const error = variableUseError(doc, use, owner);
      if (error) return error;
    }
    for (const child of node.children) {
      const error = walk(child, owner);
      if (error) return error;
    }
    return null;
  };
  for (const screen of doc.screens) {
    const error = walk(screen.root, { screenId: screen.id });
    if (error) return error;
    for (const use of actionVariableUses(screen.scaffold)) {
      const scaffoldError = variableUseError(doc, use, { screenId: screen.id });
      if (scaffoldError) return scaffoldError;
    }
  }
  for (const component of doc.components) {
    const error = walk(component.root, { componentId: component.id });
    if (error) return error;
  }
  return null;
}

/** The first invalid variable use inside one subtree placed in `owner`, or `null`. */
export function subtreeVariableError(doc: ProjectDocument, node: WidgetNode, owner: UseOwner): string | null {
  for (const use of nodeVariableUses(node)) {
    const error = variableUseError(doc, use, owner);
    if (error) return error;
  }
  for (const child of node.children) {
    const error = subtreeVariableError(doc, child, owner);
    if (error) return error;
  }
  return null;
}

export const defaultInitial = (type: StateVariableType): StateVariableValue => (type === "string" ? "" : type === "bool" ? false : type === "json" ? "null" : 0);

/** Rewrites variable ids in bindings/actions and `{{state.name}}` texts of a subtree (used when a screen is duplicated). */
export function rewriteVariableIds(value: unknown, ids: ReadonlyMap<string, string>): void {
  if (Array.isArray(value)) value.forEach((v) => rewriteVariableIds(v, ids));
  else if (isRecord(value)) {
    if (typeof value.variableId === "string" && ids.has(value.variableId)) value.variableId = ids.get(value.variableId);
    if (typeof value.valueVariable === "string" && ids.has(value.valueVariable)) value.valueVariable = ids.get(value.valueVariable);
    Object.values(value).forEach((v) => rewriteVariableIds(v, ids));
  }
}

export function remapVariables(node: WidgetNode, ids: ReadonlyMap<string, string>, names: ReadonlyMap<string, string>): void {
  const rewrite = (value: unknown): void => rewriteVariableIds(value, ids);
  const renameIn = (text: string) =>
    text.replace(STATE_PLACEHOLDER_PATTERN, (whole, name: string) => (names.has(name) ? `{{state.${names.get(name)}}}` : whole));
  rewrite(node.visibleWhen);
  rewrite(node.propRules);
  const rename = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach((v, i) => {
        if (typeof v === "string") value[i] = renameIn(v);
        else rename(v);
      });
    }
    else if (isRecord(value)) {
      for (const [k, v] of Object.entries(value)) {
        if (typeof v === "string") value[k] = renameIn(v);
        else rename(v);
      }
    }
  };
  rename(node.visibleWhen);
  rename(node.propRules);
  if (node.type !== "Unsupported") {
    rewrite(node.props);
    if (node.type === "Text") node.props.text = renameIn(node.props.text);
    if (node.type === "Button") node.props.label = renameIn(node.props.label);
  }
  node.children.forEach((c) => remapVariables(c, ids, names));
}
