import { produce } from "immer";
import { GUARD_LIMIT, createId, getGuard, guardError, guardsOf, variablesOf, type Condition, type Guard, type ProjectDocument, type RoutingConfig } from "@/core/document";
import { fail, succeed, type CommandResult } from "./result";

/** A condition that is valid as it stands: the first global yes/no variable being false, else two equal literals. */
function starterCondition(doc: ProjectDocument): Condition {
  const flag = variablesOf(doc).find((v) => v.type === "bool" && v.scope.type === "app");
  return flag
    ? { type: "compare", left: { type: "variable", variableId: flag.id }, op: "eq", right: { type: "value", value: false } }
    : { type: "compare", left: { type: "value", value: "" }, op: "eq", right: { type: "value", value: "" } };
}

/** Writes `routing` back, dropping it when nothing is left in it. */
function withRouting(doc: ProjectDocument, edit: (r: RoutingConfig) => void): ProjectDocument {
  return produce(doc, (d) => {
    const r: RoutingConfig = d.routing ?? { guards: [] };
    edit(r);
    if (r.guards.length === 0 && !r.notFoundScreenId && !r.errorScreenId) delete d.routing;
    else d.routing = r;
  });
}

export function addGuard(doc: ProjectDocument, args: { name?: string; redirectTo?: string } = {}): CommandResult {
  if (guardsOf(doc).length >= GUARD_LIMIT) return fail("invalid-props", `A project can have at most ${GUARD_LIMIT} guards`);
  if (doc.screens.length < 2) return fail("invalid-props", "Add a second screen first: a guard sends users from one screen to another");
  const redirectTo = args.redirectTo ?? doc.screens[1].id;
  const guard: Guard = {
    id: createId("guard"),
    name: (args.name ?? `Guard ${guardsOf(doc).length + 1}`).trim(),
    condition: starterCondition(doc),
    redirectTo,
    scope: { mode: "all", screenIds: [] },
  };
  const problem = guardError(doc, guard);
  if (problem) return fail("invalid-props", problem);
  return succeed(withRouting(doc, (r) => void r.guards.push(guard)), { label: "Add guard" });
}

export type GuardPatch = Partial<Pick<Guard, "name" | "condition" | "redirectTo" | "scope">>;

export function updateGuard(doc: ProjectDocument, id: string, patch: GuardPatch): CommandResult {
  const current = getGuard(doc, id);
  if (!current) return fail("not-found", "Guard not found");
  const merged: Guard = { ...current, ...patch, name: (patch.name ?? current.name).trim() };
  if (!merged.name) return fail("invalid-props", "A guard needs a name");
  const problem = guardError(doc, merged);
  if (problem) return fail("invalid-props", problem);
  return succeed(withRouting(doc, (r) => void (r.guards = r.guards.map((g) => (g.id === id ? merged : g)))), { label: "Edit guard", coalesceKey: `guard:${id}` });
}

export function deleteGuard(doc: ProjectDocument, id: string): CommandResult {
  if (!getGuard(doc, id)) return fail("not-found", "Guard not found");
  return succeed(withRouting(doc, (r) => void (r.guards = r.guards.filter((g) => g.id !== id))), { label: "Delete guard" });
}

/** Guards are checked in order: the first one that blocks a screen redirects. */
export function moveGuard(doc: ProjectDocument, id: string, direction: -1 | 1): CommandResult {
  const index = guardsOf(doc).findIndex((g) => g.id === id);
  if (index < 0) return fail("not-found", "Guard not found");
  const to = index + direction;
  if (to < 0 || to >= guardsOf(doc).length) return fail("invalid-props", "The guard is already at the end of the list");
  return succeed(
    withRouting(doc, (r) => {
      const [g] = r.guards.splice(index, 1);
      r.guards.splice(to, 0, g);
    }),
    { label: "Reorder guards" },
  );
}

/** The screens shown for an unknown path (`notFound`) and in place of Flutter's build-error widget (`error`). */
export function setRoutingScreen(doc: ProjectDocument, which: "notFound" | "error", screenId: string | undefined): CommandResult {
  if (screenId !== undefined) {
    const screen = doc.screens.find((s) => s.id === screenId);
    if (!screen) return fail("not-found", "Screen not found");
    if (screen.route?.includes(":")) return fail("invalid-props", "That screen has route parameters, so it cannot be shown without them");
  }
  const key = which === "notFound" ? "notFoundScreenId" : "errorScreenId";
  return succeed(
    withRouting(doc, (r) => {
      if (screenId) r[key] = screenId;
      else delete r[key];
    }),
    { label: which === "notFound" ? "Set 404 screen" : "Set error screen" },
  );
}

/** What a deleted screen leaves behind in the routing: guards that sent users to it go, scopes lose it, 404/error picks clear. */
export function withoutScreenRouting(routing: RoutingConfig | undefined, screenId: string): RoutingConfig | undefined {
  if (!routing) return routing;
  const guards = routing.guards
    .filter((g) => g.redirectTo !== screenId)
    .map((g) => ({ ...g, scope: { ...g.scope, screenIds: g.scope.screenIds.filter((id) => id !== screenId) } }))
    .filter((g) => !(g.scope.mode === "only" && g.scope.screenIds.length === 0));
  const next: RoutingConfig = { guards };
  if (routing.notFoundScreenId && routing.notFoundScreenId !== screenId) next.notFoundScreenId = routing.notFoundScreenId;
  if (routing.errorScreenId && routing.errorScreenId !== screenId) next.errorScreenId = routing.errorScreenId;
  return guards.length === 0 && !next.notFoundScreenId && !next.errorScreenId ? undefined : next;
}
