import type { ZodError } from "zod";
import { projectStructureSchema, knownNodeBaseSchema, unknownNodeBaseSchema } from "./schema";
import { isWidgetType, propsSchemas, type WidgetType } from "./props";
import { getWidgetDefinition, overrideColorRefs, type NodeReferences } from "./registry";
import { nodeConditionError } from "./conditional";
import { responsiveProblems } from "./responsive";
import { scaffoldReferences } from "./scaffold";
import { scaffoldConditionError } from "./scaffold-conditions";
import { routeParams } from "./values";
import { findNode, walkNodes } from "./tree";
import {
  exposedKeyError,
  findComponentCycle,
  getComponent,
  overrideValueError,
  resolveExposure,
  slotCandidateError,
  defaultSlotChildren,
  getVariant,
  namedSlotTarget,
  RESERVED_SLOT_KEYS,
  isActionValue,
  isRoleValue,
  slotChildError,
  variantKeyError,
  slotTakesList,
  slotTarget,
} from "./components";
import { getPlacementError } from "./placement";
import { functionBodyError, functionsOf } from "./functions";
import { dependenciesOf } from "./dependencies";
import { builtinSlotProblems } from "./builtin-slots";
import { connectionProblems } from "./connections";
import { customWidgetDefinitionProblems, customWidgetNodeProblems, customWidgetsOf } from "./custom-widgets";
import { nodeFlowError, scaffoldFlowError } from "./flows";
import { routingProblems } from "./routing";
import { actionVariableUses, getVariable, nodeVariableUses, variableUseError, variablesOf, type UseOwner } from "./state";
import {
  CURRENT_SCHEMA_VERSION,
  type ComponentDefinition,
  type ProjectDocument,
  type ScreenDocument,
  type WidgetNode,
} from "./types";

export type ValidationIssue = { path: string; message: string };
export type ParseResult =
  | { ok: true; value: ProjectDocument }
  | { ok: false; errors: ValidationIssue[] };

export function formatPath(path: ReadonlyArray<PropertyKey>): string {
  let out = "";
  for (const seg of path) {
    if (typeof seg === "number") out += `[${seg}]`;
    else out += out ? `.${String(seg)}` : String(seg);
  }
  return out;
}

function zodIssues(error: ZodError, prefix: ReadonlyArray<PropertyKey>): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: formatPath([...prefix, ...issue.path]),
    message: issue.message,
  }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/* ------------------------------------------------------------------ nodes */

type NodeParseContext = { issues: ValidationIssue[] };

/** Layers 1+2 for one node subtree: structure, then per-widget props. Unknown types become Unsupported. */
function parseNode(raw: unknown, path: ReadonlyArray<PropertyKey>, ctx: NodeParseContext): WidgetNode | null {
  if (!isRecord(raw)) {
    ctx.issues.push({ path: formatPath(path), message: "expected a node object" });
    return null;
  }
  const type = raw.type;
  if (typeof type === "string" && isWidgetType(type)) {
    const base = knownNodeBaseSchema.safeParse(raw);
    if (!base.success) {
      ctx.issues.push(...zodIssues(base.error, path));
      return null;
    }
    const props = propsSchemas[type].safeParse(base.data.props);
    if (!props.success) {
      ctx.issues.push(...zodIssues(props.error, [...path, "props"]));
      return null;
    }
    const children = parseChildren(base.data.children, path, ctx);
    if (!children) return null;
    const node: Record<string, unknown> = { id: base.data.id, type, props: props.data, children };
    if (base.data.editor) node.editor = base.data.editor;
    if (base.data.visibleWhen) node.visibleWhen = base.data.visibleWhen;
    if (base.data.propRules) node.propRules = base.data.propRules;
    if (base.data.responsive) node.responsive = base.data.responsive;
    if (base.data.animation) node.animation = base.data.animation;
    return node as unknown as WidgetNode;
  }

  const base = unknownNodeBaseSchema.safeParse(raw);
  if (!base.success) {
    ctx.issues.push(...zodIssues(base.error, path));
    return null;
  }
  const children = parseChildren(base.data.children, path, ctx);
  if (!children) return null;
  const { id, type: originalType, children: _children, editor, visibleWhen, propRules, responsive, animation, ...rest } = base.data;
  void _children;
  const node: WidgetNode = { id, type: "Unsupported", originalType, raw: rest, children };
  if (editor) node.editor = editor;
  if (visibleWhen) node.visibleWhen = visibleWhen;
  if (propRules) node.propRules = propRules;
  if (responsive) node.responsive = responsive;
  if (animation) node.animation = animation;
  return node;
}

function parseChildren(rawChildren: unknown[], path: ReadonlyArray<PropertyKey>, ctx: NodeParseContext): WidgetNode[] | null {
  const children: WidgetNode[] = [];
  let ok = true;
  rawChildren.forEach((child, i) => {
    const parsed = parseNode(child, [...path, "children", i], ctx);
    if (parsed) children.push(parsed);
    else ok = false;
  });
  return ok ? children : null;
}

/* ------------------------------------------------------------- invariants */

type Owner = { path: ReadonlyArray<PropertyKey>; root: WidgetNode; use: UseOwner };

export function nodeReferences(node: WidgetNode): NodeReferences {
  const refs: NodeReferences = { colorTokenIds: [], textStyleTokenIds: [], assetIds: [], screenIds: [] };
  if (node.type === "Unsupported") return refs;
  const def = getWidgetDefinition(node.type as WidgetType);
  const found = def.collectReferences?.(node.props as never);
  if (found) {
    refs.colorTokenIds.push(...(found.colorTokenIds ?? []));
    refs.textStyleTokenIds.push(...(found.textStyleTokenIds ?? []));
    refs.assetIds.push(...(found.assetIds ?? []));
    refs.screenIds.push(...(found.screenIds ?? []));
  }
  // Colors of conditional prop rules.
  for (const rules of Object.values(node.propRules ?? {})) refs.colorTokenIds.push(...overrideColorRefs(Object.fromEntries(rules.map((r, i) => [String(i), r.value]))));
  return refs;
}

/** Layer 3: unique IDs, child arity, allowed parents, and resolvable references. */
export function validateInvariants(doc: ProjectDocument): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Map<string, string>();
  const claim = (id: string, where: string) => {
    const prev = seen.get(id);
    if (prev) issues.push({ path: where, message: `duplicate id "${id}" (also used at ${prev})` });
    else seen.set(id, where);
  };

  claim(doc.id, "id");
  doc.theme.colors.forEach((t, i) => claim(t.id, `theme.colors[${i}].id`));
  doc.theme.textStyles.forEach((t, i) => claim(t.id, `theme.textStyles[${i}].id`));
  doc.assets.forEach((a, i) => claim(a.id, `assets[${i}].id`));
  const providerNames = new Set(variablesOf(doc).map((v) => `${v.name}Provider`));
  const functionNames = new Set<string>();
  functionsOf(doc).forEach((f, i) => {
    claim(f.id, `functions[${i}].id`);
    if (functionNames.has(f.name)) issues.push({ path: `functions[${i}].name`, message: `function name "${f.name}" is used twice` });
    functionNames.add(f.name);
    if (providerNames.has(f.name)) issues.push({ path: `functions[${i}].name`, message: `function name "${f.name}" collides with a state provider` });
    const bodyError = functionBodyError(f.body);
    if (bodyError) issues.push({ path: `functions[${i}].body`, message: `function "${f.name}": ${bodyError}` });
  });
  customWidgetsOf(doc).forEach((w, i) => claim(w.id, `customWidgets[${i}].id`));
  issues.push(...customWidgetDefinitionProblems(doc));
  issues.push(...connectionProblems(doc));
  const packageNames = new Set<string>();
  dependenciesOf(doc).forEach((d, i) => {
    if (packageNames.has(d.name)) issues.push({ path: `dependencies[${i}].name`, message: `package "${d.name}" is listed twice` });
    packageNames.add(d.name);
  });
  const variableNames = new Map<string, number>();
  issues.push(...routingProblems(doc));
  const modeVar = doc.theme.app?.themeModeVariableId;
  if (modeVar) {
    const v = getVariable(doc, modeVar);
    if (!v || v.type !== "bool" || v.scope.type !== "app") issues.push({ path: "theme.app.themeModeVariableId", message: "the dark-mode variable must be a global yes/no variable" });
  }
  variablesOf(doc).forEach((v, i) => {
    claim(v.id, `state.variables[${i}].id`);
    if (variableNames.has(v.name)) issues.push({ path: `state.variables[${i}].name`, message: `variable name "${v.name}" is used twice` });
    else variableNames.set(v.name, i);
    const scope = v.scope;
    if (scope.type === "screen" && !doc.screens.some((s) => s.id === scope.screenId)) {
      issues.push({ path: `state.variables[${i}].scope`, message: `variable "${v.name}" is scoped to unknown screen "${scope.screenId}"` });
    }
    if (v.persist && scope.type !== "app") issues.push({ path: `state.variables[${i}].persist`, message: `variable "${v.name}" is kept between launches, which only global variables can be` });
    if (scope.type === "component" && !doc.components.some((c) => c.id === scope.componentId)) {
      issues.push({ path: `state.variables[${i}].scope`, message: `variable "${v.name}" is scoped to unknown component "${scope.componentId}"` });
    }
  });

  const colorIds = new Set(doc.theme.colors.map((t) => t.id));
  const textStyleIds = new Set(doc.theme.textStyles.map((t) => t.id));
  const assetIds = new Set(doc.assets.map((a) => a.id));
  const screenIds = new Set(doc.screens.map((s) => s.id));

  doc.theme.textStyles.forEach((t, i) => {
    const c = t.style.color;
    if (c && "role" in c) {
      issues.push({ path: `theme.textStyles[${i}].style.color`, message: "theme text styles are constants and cannot use a theme color role" });
    }
    if (c && "tokenId" in c && !colorIds.has(c.tokenId)) {
      issues.push({ path: `theme.textStyles[${i}].style.color`, message: `unknown color token "${c.tokenId}"` });
    }
  });

  doc.screens.forEach((screen, i) => {
    if (!screen.scaffold) return;
    for (const use of actionVariableUses(screen.scaffold)) {
      const error = variableUseError(doc, use, { screenId: screen.id });
      if (error) issues.push({ path: `screens[${i}].scaffold`, message: error });
    }
    const scaffoldFlow = scaffoldFlowError(doc, screen.scaffold, { screenId: screen.id });
    if (scaffoldFlow) issues.push({ path: `screens[${i}].scaffold`, message: scaffoldFlow });
    const scaffoldCondition = scaffoldConditionError(doc, screen.scaffold, { screenId: screen.id });
    if (scaffoldCondition) issues.push({ path: `screens[${i}].scaffold`, message: scaffoldCondition });
    const refs = scaffoldReferences(screen.scaffold);
    refs.colorTokenIds.forEach((id) => {
      if (!colorIds.has(id)) issues.push({ path: `screens[${i}].scaffold`, message: `unknown color token "${id}"` });
    });
    refs.textStyleTokenIds.forEach((id) => {
      if (!textStyleIds.has(id)) issues.push({ path: `screens[${i}].scaffold`, message: `unknown text style token "${id}"` });
    });
    refs.screenIds.forEach((id) => {
      if (!screenIds.has(id)) issues.push({ path: `screens[${i}].scaffold`, message: `action navigates to unknown screen "${id}"` });
    });
  });

  const routeOwners = new Map<string, number>();
  doc.screens.forEach((s, i) => {
    if (!s.route) return;
    const other = routeOwners.get(s.route);
    if (other !== undefined) issues.push({ path: `screens[${i}].route`, message: `route "${s.route}" is already used by screen ${other + 1}` });
    else routeOwners.set(s.route, i);
    if (i === 0 && routeParams(s.route).length > 0) issues.push({ path: `screens[${i}].route`, message: "the first screen cannot have route parameters" });
    if (s.route === "/" && i !== 0 && !doc.screens[0].route) {
      issues.push({ path: `screens[${i}].route`, message: 'route "/" belongs to the first screen (the app home) unless that screen has its own route' });
    }
  });

  const owners: Owner[] = [
    ...doc.screens.map((s, i): Owner => ({ path: ["screens", i, "root"], root: s.root, use: { screenId: s.id } })),
    ...doc.components.map((c, i): Owner => ({ path: ["components", i, "root"], root: c.root, use: { componentId: c.id } })),
  ];
  doc.screens.forEach((s, i) => claim(s.id, `screens[${i}].id`));
  doc.components.forEach((c, i) => claim(c.id, `components[${i}].id`));

  for (const owner of owners) {
    const visit = (node: WidgetNode, path: ReadonlyArray<PropertyKey>, parent: WidgetNode | null) => {
      const where = formatPath(path);
      claim(node.id, `${where}.id`);

      if (node.type !== "Unsupported") {
        const def = getWidgetDefinition(node.type as WidgetType);
        if (def.childRule === "none" && node.children.length > 0) {
          issues.push({ path: `${where}.children`, message: `${node.type} cannot have children` });
        } else if (def.childRule === "single" && node.children.length > 1) {
          issues.push({ path: `${where}.children`, message: `${node.type} accepts at most one child` });
        }
        if (def.allowedParents) {
          if (!parent) {
            issues.push({ path: where, message: `${node.type} must be placed inside ${def.allowedParents.join(" or ")}` });
          } else if (parent.type !== "Unsupported" && parent.type !== "ComponentInstance" && !def.allowedParents.includes(parent.type)) {
            issues.push({ path: where, message: `${node.type} is not allowed inside ${parent.type}` });
          }
        }
        if (node.type === "ComponentInstance") {
          validateInstance(doc, node, where, issues);
        }
        for (const message of builtinSlotProblems(node)) issues.push({ path: where, message });
        if (node.type === "CustomWidget") {
          for (const message of customWidgetNodeProblems(doc, node)) issues.push({ path: where, message });
        }
        const refs = nodeReferences(node);
        refs.colorTokenIds.forEach((id) => {
          if (!colorIds.has(id)) issues.push({ path: `${where}.props`, message: `unknown color token "${id}"` });
        });
        refs.textStyleTokenIds.forEach((id) => {
          if (!textStyleIds.has(id)) issues.push({ path: `${where}.props`, message: `unknown text style token "${id}"` });
        });
        refs.assetIds.forEach((id) => {
          if (!assetIds.has(id)) issues.push({ path: `${where}.props`, message: `unknown asset "${id}"` });
        });
        refs.screenIds.forEach((id) => {
          if (!screenIds.has(id)) issues.push({ path: `${where}.props`, message: `action navigates to unknown screen "${id}"` });
        });
        for (const use of nodeVariableUses(node)) {
          const error = variableUseError(doc, use, owner.use);
          if (error) issues.push({ path: `${where}.props`, message: error });
        }
        const flowProblem = nodeFlowError(doc, node, owner.use);
        if (flowProblem) issues.push({ path: `${where}.props`, message: flowProblem });
        const conditionProblem = nodeConditionError(doc, node, owner.use);
        if (conditionProblem) issues.push({ path: where, message: conditionProblem });
        for (const problem of responsiveProblems(doc, node)) issues.push({ path: `${where}.responsive`, message: problem });
      }
      node.children.forEach((child, i) => visit(child, [...path, "children", i], node));
    };
    visit(owner.root, owner.path, null);
  }

  doc.components.forEach((component, i) => validateComponent(component, `components[${i}]`, issues));
  doc.components.forEach((component, i) =>
    (component.variants ?? []).forEach((variant, j) =>
      overrideColorRefs(variant.values).forEach((id) => {
        if (!colorIds.has(id)) issues.push({ path: `components[${i}].variants[${j}].values`, message: `unknown color token "${id}"` });
      }),
    ),
  );
  const cycle = findComponentCycle(doc);
  if (cycle) {
    const names = cycle.map((id) => getComponent(doc, id)?.name ?? id);
    issues.push({ path: "components", message: `circular component reference: ${names.join(" → ")}` });
  }
  return issues;
}

/** Layer-3 checks for one instance: the component exists and every override is a valid value of its target prop. */
export function validateInstance(
  doc: ProjectDocument,
  node: Extract<WidgetNode, { type: "ComponentInstance" }>,
  where: string,
  issues: ValidationIssue[],
): void {
  const component = getComponent(doc, node.props.componentId);
  if (!component) {
    issues.push({ path: `${where}.props.componentId`, message: `unknown component "${node.props.componentId}"` });
    return;
  }
  if (node.props.variant !== undefined && !getVariant(component, node.props.variant)) {
    issues.push({ path: `${where}.props.variant`, message: `component "${component.name}" has no variant "${node.props.variant}"` });
  }
  const own = defaultSlotChildren(node);
  if (own.length > 0) {
    const target = slotTarget(component);
    if (!target) issues.push({ path: `${where}.children`, message: slotChildError(component, "", 0) ?? "no content slot" });
    else {
      if (!slotTakesList(target) && own.length > 1) issues.push({ path: `${where}.children`, message: `the slot of "${component.name}" holds a single widget` });
      own.forEach((child) => {
        const type = child.type === "Unsupported" ? child.originalType : child.type;
        const err = getPlacementError({ ...target, children: [] }, type, 0);
        if (err) issues.push({ path: `${where}.children[${node.children.indexOf(child)}]`, message: err });
      });
    }
  }
  const seenSlots = new Set<string>();
  node.children.forEach((child, i) => {
    if (child.type !== "SlotContent") return;
    const at = `${where}.children[${i}]`;
    const target = namedSlotTarget(component, child.props.slot);
    if (!target) issues.push({ path: `${at}.props.slot`, message: `component "${component.name}" has no slot named "${child.props.slot}"` });
    else {
      if (!slotTakesList(target) && child.children.length > 1) issues.push({ path: at, message: `the "${child.props.slot}" slot holds a single widget` });
      child.children.forEach((grand, g) => {
        const type = grand.type === "Unsupported" ? grand.originalType : grand.type;
        const err = getPlacementError({ ...target, children: [] }, type, 0);
        if (err) issues.push({ path: `${at}.children[${g}]`, message: err });
      });
    }
    if (seenSlots.has(child.props.slot)) issues.push({ path: `${at}.props.slot`, message: `slot "${child.props.slot}" has two content blocks; merge them` });
    seenSlots.add(child.props.slot);
  });
  for (const [key, value] of Object.entries(node.props.overrides)) {
    const exposed = component.exposedProps.find((e) => e.key === key);
    if (!exposed) {
      issues.push({ path: `${where}.props.overrides.${key}`, message: `component "${component.name}" has no parameter "${key}"` });
      continue;
    }
    const target = findNode(component.root, exposed.target.nodeId);
    if (!target) continue; // reported by validateComponent
    const error = overrideValueError(target, exposed.target.prop, value);
    if (error) issues.push({ path: `${where}.props.overrides.${key}`, message: error });
  }
}

function validateComponent(component: ComponentDefinition, where: string, issues: ValidationIssue[]): void {
  if (component.slotNodeId) {
    const target = slotTarget(component);
    if (!target) issues.push({ path: `${where}.slotNodeId`, message: `slot node "${component.slotNodeId}" does not exist in component "${component.name}"` });
    else {
      const problem = slotCandidateError(target);
      if (problem) issues.push({ path: `${where}.slotNodeId`, message: problem });
    }
  }
  const slotKeys = new Set<string>();
  const slotNodes = new Set<string>(component.slotNodeId ? [component.slotNodeId] : []);
  (component.slots ?? []).forEach((slot, i) => {
    const at = `${where}.slots[${i}]`;
    if (!/^[a-z][A-Za-z0-9]*$/.test(slot.key) || RESERVED_SLOT_KEYS.has(slot.key)) issues.push({ path: `${at}.key`, message: `slot name "${slot.key}" is not a valid parameter name` });
    if (slotKeys.has(slot.key)) issues.push({ path: `${at}.key`, message: `duplicate slot "${slot.key}"` });
    if (component.exposedProps.some((p) => p.key === slot.key)) issues.push({ path: `${at}.key`, message: `slot "${slot.key}" has the same name as a parameter` });
    slotKeys.add(slot.key);
    const target = findNode(component.root, slot.nodeId);
    if (!target) issues.push({ path: `${at}.nodeId`, message: `slot node "${slot.nodeId}" does not exist in component "${component.name}"` });
    else {
      const problem = slotCandidateError(target);
      if (problem) issues.push({ path: `${at}.nodeId`, message: problem });
    }
    if (slotNodes.has(slot.nodeId)) issues.push({ path: `${at}.nodeId`, message: "two slots cannot use the same widget" });
    slotNodes.add(slot.nodeId);
  });
  const variantKeys = new Set<string>();
  (component.variants ?? []).forEach((variant, i) => {
    const at = `${where}.variants[${i}]`;
    const keyProblem = variantKeyError(variant.key);
    if (keyProblem) issues.push({ path: `${at}.key`, message: keyProblem });
    if (variantKeys.has(variant.key)) issues.push({ path: `${at}.key`, message: `duplicate variant "${variant.key}"` });
    variantKeys.add(variant.key);
    for (const [paramKey, value] of Object.entries(variant.values)) {
      const exposed = component.exposedProps.find((e) => e.key === paramKey);
      const target = exposed ? findNode(component.root, exposed.target.nodeId) : null;
      if (!exposed || !target) {
        issues.push({ path: `${at}.values.${paramKey}`, message: `variant "${variant.key}" sets "${paramKey}", which is not a parameter of "${component.name}"` });
        continue;
      }
      const error = overrideValueError(target, exposed.target.prop, value);
      if (error) issues.push({ path: `${at}.values.${paramKey}`, message: error });
      if (isActionValue(value)) issues.push({ path: `${at}.values.${paramKey}`, message: "variants cannot set action parameters (they have no constant default)" });
      if (isRoleValue(value)) issues.push({ path: `${at}.values.${paramKey}`, message: "variant values become constant defaults in Dart and cannot use a theme color role" });
    }
  });
  const keys = new Set<string>();
  component.exposedProps.forEach((exposed, i) => {
    const at = `${where}.exposedProps[${i}]`;
    const keyProblem = exposedKeyError(exposed.key);
    if (keyProblem) issues.push({ path: `${at}.key`, message: `parameter key "${exposed.key}": ${keyProblem}` });
    if (keys.has(exposed.key)) issues.push({ path: `${at}.key`, message: `duplicate parameter key "${exposed.key}"` });
    keys.add(exposed.key);
    const resolved = resolveExposure(component, exposed);
    if (!resolved.ok) issues.push({ path: `${at}.target`, message: resolved.message });
  });
}

/* ------------------------------------------------------------------ parse */

/** Reads `schemaVersion` first, migrates step by step, then runs full validation. */
export function parseProject(raw: unknown): ParseResult {
  if (!isRecord(raw)) return { ok: false, errors: [{ path: "", message: "expected a project object" }] };

  const version = raw.schemaVersion;
  if (version !== undefined && (typeof version !== "number" || !Number.isInteger(version) || version < 0)) {
    return { ok: false, errors: [{ path: "schemaVersion", message: "invalid schemaVersion" }] };
  }
  // Documents saved before versioning had no `schemaVersion`: treat them as v0 and migrate upwards.
  const source: Record<string, unknown> = version === undefined ? { ...raw, schemaVersion: 0 } : raw;
  if (version !== undefined && version > CURRENT_SCHEMA_VERSION) {
    return {
      ok: false,
      errors: [
        {
          path: "schemaVersion",
          message: `unsupported schema version ${version}; this app supports up to ${CURRENT_SCHEMA_VERSION}`,
        },
      ],
    };
  }
  const migrated = migrate(source);

  const structure = projectStructureSchema.safeParse(migrated);
  if (!structure.success) return { ok: false, errors: zodIssues(structure.error, []) };

  const ctx: NodeParseContext = { issues: [] };
  const screens: ScreenDocument[] = [];
  structure.data.screens.forEach((s, i) => {
    const root = parseNode(s.root, ["screens", i, "root"], ctx);
    if (root) screens.push({ ...s, root });
  });
  const components: ComponentDefinition[] = [];
  structure.data.components.forEach((c, i) => {
    const root = parseNode(c.root, ["components", i, "root"], ctx);
    if (root) components.push({ ...c, root });
  });
  if (ctx.issues.length > 0) return { ok: false, errors: ctx.issues };

  const doc: ProjectDocument = { ...structure.data, screens, components };
  const invariantIssues = validateInvariants(doc);
  if (invariantIssues.length > 0) return { ok: false, errors: invariantIssues };
  return { ok: true, value: doc };
}

/** Migration steps keyed by the version they upgrade from. Each step must produce the next version intact. */
const migrations: Record<number, (doc: Record<string, unknown>) => Record<string, unknown>> = {
  /** v0 (unversioned, early editor saves) → v1: version stamp + the arrays introduced with v1. */
  0: (doc) => ({
    ...doc,
    schemaVersion: 1,
    assets: Array.isArray(doc.assets) ? doc.assets : [],
    components: Array.isArray(doc.components) ? doc.components : [],
    functions: Array.isArray(doc.functions) ? doc.functions : [],
    dependencies: Array.isArray(doc.dependencies) ? doc.dependencies : [],
    connections: Array.isArray(doc.connections) ? doc.connections : [],
    customWidgets: Array.isArray(doc.customWidgets) ? doc.customWidgets : [],
    routing: doc.routing ?? undefined,
  }),
};

function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  let current = raw;
  while ((current.schemaVersion as number) < CURRENT_SCHEMA_VERSION) {
    const step = migrations[current.schemaVersion as number];
    if (!step) throw new Error(`no migration from schema version ${String(current.schemaVersion)}`);
    current = step(current);
  }
  return current;
}

/* -------------------------------------------------------------- serialize */

function serializeNode(node: WidgetNode): Record<string, unknown> {
  const children = node.children.map(serializeNode);
  if (node.type === "Unsupported") {
    const out: Record<string, unknown> = { id: node.id, type: node.originalType, ...structuredClone(node.raw), children };
    if (node.editor) out.editor = { ...node.editor };
    if (node.visibleWhen) out.visibleWhen = structuredClone(node.visibleWhen);
    if (node.propRules) out.propRules = structuredClone(node.propRules);
    if (node.responsive) out.responsive = structuredClone(node.responsive);
    if (node.animation) out.animation = structuredClone(node.animation);
    return out;
  }
  const out: Record<string, unknown> = { id: node.id, type: node.type, props: structuredClone(node.props), children };
  if (node.editor) out.editor = { ...node.editor };
  if (node.visibleWhen) out.visibleWhen = structuredClone(node.visibleWhen);
  if (node.propRules) out.propRules = structuredClone(node.propRules);
  if (node.responsive) out.responsive = structuredClone(node.responsive);
  if (node.animation) out.animation = structuredClone(node.animation);
  return out;
}

/** Plain JSON value; Unsupported nodes are written back with their original type and data. */
export function serializeProject(doc: ProjectDocument): unknown {
  return {
    ...doc,
    screens: doc.screens.map((s) => ({ ...s, root: serializeNode(s.root) })),
    components: doc.components.map((c) => ({ ...c, root: serializeNode(c.root) })),
  };
}

export function walkProjectNodes(doc: ProjectDocument, visit: (node: WidgetNode) => void): void {
  for (const s of doc.screens) walkNodes(s.root, (n) => void visit(n));
  for (const c of doc.components) walkNodes(c.root, (n) => void visit(n));
}
