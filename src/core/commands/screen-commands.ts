import { produce } from "immer";
import {
  createRootNode,
  createScreen,
  createId,
  regenerateIds,
  walkNodes,
  withoutNavigationTo,
  routeParams,
  actionVariableUses,
  remapVariables,
  scaffoldConditionError,
  scaffoldFlowError,
  disposeFlowError,
  variableUseError,
  rewriteVariableIds,
  variablesOf,
  routeSchema,
  routingProblems,
  scaffoldReferences,
  scaffoldSchema,
  scaffoldRuleTarget,
  scaffoldRuleValueError,
  reindexRules,
  pruneRules,
  type ProjectDocument,
  type ScaffoldPart,
  SCREEN_EVENT_LABELS,
  type ScreenEventPart,
} from "@/core/document";
import { fail, succeed, type CommandResult } from "./result";
import { withoutScreenRouting } from "./routing-commands";

export function addScreen(doc: ProjectDocument, args: { name?: string; width?: number; height?: number } = {}): CommandResult {
  const base = doc.screens[doc.screens.length - 1];
  const screen = createScreen(args.name ?? `Screen ${doc.screens.length + 1}`, args.width ?? base?.width, args.height ?? base?.height);
  const next = produce(doc, (d) => void d.screens.push(screen));
  return succeed(next, { label: "Add screen", activeScreenId: screen.id, selectNodeId: null });
}

export function renameScreen(doc: ProjectDocument, screenId: string, name: string): CommandResult {
  if (!doc.screens.some((s) => s.id === screenId)) return fail("not-found", `Screen ${screenId} not found`);
  const trimmed = name.trim();
  if (trimmed === "") return fail("invalid-props", "Screen name cannot be empty");
  const next = produce(doc, (d) => {
    const s = d.screens.find((x) => x.id === screenId);
    if (s) s.name = trimmed;
  });
  return succeed(next, { label: "Rename screen", coalesceKey: `screen-name:${screenId}` });
}

export function deleteScreen(doc: ProjectDocument, screenId: string): CommandResult {
  const index = doc.screens.findIndex((s) => s.id === screenId);
  if (index < 0) return fail("not-found", `Screen ${screenId} not found`);
  if (doc.screens.length === 1) return fail("last-screen", "A project needs at least one screen");
  const fallback = doc.screens[index === 0 ? 1 : index - 1].id;
  const next = produce(doc, (d) => {
    d.screens.splice(index, 1);
    const routing = withoutScreenRouting(d.routing, screenId);
    if (routing) d.routing = routing;
    else delete d.routing;
    // A screen-scope variable can only be used inside its own screen, which is gone: it goes with it.
    if (d.state) d.state.variables = d.state.variables.filter((v) => !(v.scope.type === "screen" && v.scope.screenId === screenId));
    // Actions that navigated to this screen have nowhere to go any more: clear them (undo restores them with the screen).
    const clear = (root: Parameters<typeof walkNodes>[0]) =>
      walkNodes(root, (n) => {
        if (n.type === "Unsupported") return;
        // Plain actions, flow steps and component-instance overrides all hold `navigate` actions somewhere inside the props.
        (n as { props: unknown }).props = withoutNavigationTo(n.props, screenId);
      });
    d.screens.forEach((s) => {
      clear(s.root);
      if (s.scaffold) s.scaffold = withoutNavigationTo(s.scaffold, screenId);
    });
    d.components.forEach((c) => clear(c.root));
  });
  return succeed(next, { label: "Delete screen", activeScreenId: fallback, selectNodeId: null });
}

export function duplicateScreen(doc: ProjectDocument, screenId: string): CommandResult {
  const index = doc.screens.findIndex((s) => s.id === screenId);
  if (index < 0) return fail("not-found", `Screen ${screenId} not found`);
  const src = doc.screens[index];
  const copy = { ...structuredClone(src), id: createId("screen"), name: `${src.name} copy`, root: regenerateIds(src.root) };
  // The copy gets its own screen-scope variables (same values, new ids/names) and points at them.
  const ownVariables = variablesOf(doc).filter((v) => v.scope.type === "screen" && v.scope.screenId === screenId);
  const ids = new Map<string, string>();
  const names = new Map<string, string>();
  const taken = new Set(variablesOf(doc).map((v) => v.name));
  const clones = ownVariables.map((v) => {
    let name = `${v.name}Copy`;
    for (let i = 2; taken.has(name); i += 1) name = `${v.name}Copy${i}`;
    taken.add(name);
    const id = createId("variable");
    ids.set(v.id, id);
    names.set(v.name, name);
    return { ...v, id, name, scope: { type: "screen" as const, screenId: copy.id } };
  });
  if (clones.length > 0) {
    remapVariables(copy.root, ids, names);
    rewriteVariableIds(copy.scaffold, ids);
  }
  const next = produce(doc, (d) => {
    d.screens.splice(index + 1, 0, copy);
    if (clones.length > 0) d.state = { variables: [...(d.state?.variables ?? []), ...clones] };
  });
  return succeed(next, { label: "Duplicate screen", activeScreenId: copy.id, selectNodeId: null });
}

export function setScreenSize(doc: ProjectDocument, screenId: string, width: number, height: number): CommandResult {
  if (!doc.screens.some((s) => s.id === screenId)) return fail("not-found", `Screen ${screenId} not found`);
  if (!(width > 0) || !(height > 0)) return fail("invalid-props", "Screen size must be positive");
  const next = produce(doc, (d) => {
    const s = d.screens.find((x) => x.id === screenId);
    if (s) {
      s.width = width;
      s.height = height;
    }
  });
  return succeed(next, { label: "Change device size" });
}

/** The defined way to clear a root: replaces it with a fresh default root. */
export function resetScreen(doc: ProjectDocument, screenId: string): CommandResult {
  if (!doc.screens.some((s) => s.id === screenId)) return fail("not-found", `Screen ${screenId} not found`);
  const root = createRootNode();
  const next = produce(doc, (d) => {
    const s = d.screens.find((x) => x.id === screenId);
    if (s) s.root = root;
  });
  return succeed(next, { label: "Reset screen", selectNodeId: root.id });
}

export function renameProject(doc: ProjectDocument, name: string): CommandResult {
  const trimmed = name.trim();
  if (trimmed === "") return fail("invalid-props", "Project name cannot be empty");
  return succeed(produce(doc, (d) => void (d.name = trimmed)), { label: "Rename project", coalesceKey: "project-name" });
}

/** Replaces one Scaffold part of a screen (`undefined` removes it). The result must still be a valid scaffold with resolvable references. */
export function setScaffoldPart(doc: ProjectDocument, screenId: string, part: ScaffoldPart, value: unknown): CommandResult {
  const screen = doc.screens.find((s) => s.id === screenId);
  if (!screen) return fail("not-found", `Screen ${screenId} not found`);
  // Drop `undefined` fields (cleared optionals) so the stored document stays plain JSON.
  const clean = value === undefined ? undefined : (JSON.parse(JSON.stringify(value)) as unknown);
  const merged: Record<string, unknown> = { ...(screen.scaffold ?? {}) };
  if (clean === undefined) delete merged[part];
  else merged[part] = clean;
  // Conditional values follow their list items (a removed action takes its rules along) and go when what they set no longer fits.
  const rules = screen.scaffold?.propRules;
  if (rules) {
    const moved = pruneRules(reindexRules(rules, screen.scaffold, merged), (path, rule) => (typeof scaffoldRuleTarget(path) === "string" ? "gone" : scaffoldRuleValueError(merged as never, path, rule)));
    if (Object.keys(moved).length > 0) merged.propRules = moved;
    else delete merged.propRules;
  }
  return commitScaffold(doc, screenId, merged, `Edit ${part === "backgroundColor" ? "page background" : part in SCREEN_EVENT_LABELS ? SCREEN_EVENT_LABELS[part as ScreenEventPart].toLowerCase() : part}`, `scaffold:${screenId}:${part}`);
}

/** Validates a whole scaffold (schema, references, variable scope, conditions, flows) and stores it. Shared by every command that edits the chrome. */
export function commitScaffold(doc: ProjectDocument, screenId: string, merged: Record<string, unknown>, label: string, coalesceKey: string | undefined): CommandResult {
  const parsed = scaffoldSchema.safeParse(merged);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return fail("invalid-props", `${issue.path.length ? `${issue.path.join(".")}: ` : ""}${issue.message}`);
  }
  const refs = scaffoldReferences(parsed.data);
  const colors = new Set(doc.theme.colors.map((t) => t.id));
  const screens = new Set(doc.screens.map((s) => s.id));
  for (const id of refs.colorTokenIds) if (!colors.has(id)) return fail("invalid-reference", `unknown color token "${id}"`);
  const styles = new Set(doc.theme.textStyles.map((t) => t.id));
  for (const id of refs.textStyleTokenIds) if (!styles.has(id)) return fail("invalid-reference", `unknown text style token "${id}"`);
  for (const id of refs.screenIds) if (!screens.has(id)) return fail("invalid-reference", `action navigates to unknown screen "${id}"`);
  const owner = { screenId };
  for (const use of actionVariableUses(parsed.data)) {
    const error = variableUseError(doc, use, owner);
    if (error) return fail("invalid-reference", error);
  }
  const conditionProblem = scaffoldConditionError(doc, parsed.data, owner);
  if (conditionProblem) return fail("invalid-props", conditionProblem);
  const flowProblem = scaffoldFlowError(doc, parsed.data, owner);
  if (flowProblem) return fail("invalid-props", flowProblem);
  if (parsed.data.onDispose) {
    const disposeProblem = disposeFlowError(parsed.data.onDispose);
    if (disposeProblem) return fail("invalid-props", `onDispose: ${disposeProblem}`);
  }
  const next = produce(doc, (d) => {
    const target = d.screens.find((s) => s.id === screenId);
    if (!target) return;
    if (Object.keys(parsed.data).length === 0) delete target.scaffold;
    else target.scaffold = parsed.data;
  });
  return succeed(next, { label, coalesceKey });
}

/** Sets the go_router path of a screen (`undefined` goes back to the derived one). */
export function setScreenRoute(doc: ProjectDocument, screenId: string, route: string | undefined): CommandResult {
  if (!doc.screens.some((s) => s.id === screenId)) return fail("not-found", `Screen ${screenId} not found`);
  const trimmed = route?.trim();
  if (trimmed) {
    const parsed = routeSchema.safeParse(trimmed);
    if (!parsed.success) return fail("invalid-props", parsed.error.issues[0]?.message ?? "Invalid route");
    if (doc.screens.some((s) => s.id !== screenId && s.route === trimmed)) return fail("invalid-props", `Another screen already uses ${trimmed}`);
    const index = doc.screens.findIndex((s) => s.id === screenId);
    if (trimmed === "/" && index !== 0 && !doc.screens[0].route) return fail("invalid-props", "/ is the home route of the first screen");
    if (index === 0 && routeParams(trimmed).length > 0) return fail("invalid-props", "The first screen is the app's start page and cannot have route parameters");
  }
  const next = produce(doc, (d) => {
    const s = d.screens.find((x) => x.id === screenId);
    if (!s) return;
    if (trimmed) s.route = trimmed;
    else delete s.route;
  });
  const routingProblem = routingProblems(next)[0]; // e.g. a screen used as a guard's redirect, the 404 or the error screen cannot take parameters
  if (routingProblem) return fail("invalid-props", routingProblem.message);
  return succeed(next, { label: "Set screen route", coalesceKey: `screen-route:${screenId}` });
}
