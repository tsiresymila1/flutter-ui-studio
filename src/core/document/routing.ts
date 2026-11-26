import { z } from "zod";
import { conditionSchema, type Condition } from "./flow-model";
import { flowErrors } from "./flows";
import { singleNodeFlow } from "./flow-model";
import { getVariable } from "./state";
import { routeParams } from "./values";
import type { ProjectDocument } from "./types";

/**
 * Route guards, a 404 screen and an error screen. A guard *blocks* the screens in its scope while its condition is true and
 * sends the user to `redirectTo` (e.g. `isLoggedIn == false` → Login). Guards are checked in order; the first that blocks wins.
 */
export const GUARD_SCOPES = ["all", "only", "except"] as const;
export type GuardScopeMode = (typeof GUARD_SCOPES)[number];

export const GUARD_LIMIT = 10;

export type Guard = {
  id: string;
  name: string;
  condition: Condition;
  redirectTo: string;
  scope: { mode: GuardScopeMode; screenIds: string[] };
};
export type RoutingConfig = { guards: Guard[]; notFoundScreenId?: string; errorScreenId?: string };

export const guardSchema: z.ZodType<Guard> = z.strictObject({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(60),
  condition: conditionSchema,
  redirectTo: z.string().min(1),
  scope: z.strictObject({ mode: z.enum(GUARD_SCOPES), screenIds: z.array(z.string().min(1)).max(100) }),
});

export const routingSchema: z.ZodType<RoutingConfig> = z.strictObject({
  guards: z.array(guardSchema).max(GUARD_LIMIT),
  notFoundScreenId: z.string().min(1).optional(),
  errorScreenId: z.string().min(1).optional(),
});

export const guardsOf = (doc: ProjectDocument): Guard[] => doc.routing?.guards ?? [];
export const getGuard = (doc: ProjectDocument, id: string): Guard | undefined => guardsOf(doc).find((g) => g.id === id);

/** Whether `guard` applies to `screenId` (the redirect target itself is never guarded by its own guard). */
export function guardCovers(guard: Guard, screenId: string): boolean {
  if (screenId === guard.redirectTo) return false;
  if (guard.scope.mode === "all") return true;
  const listed = guard.scope.screenIds.includes(screenId);
  return guard.scope.mode === "only" ? listed : !listed;
}

/** Variable ids a condition reads (literal and variable operands are the only ones a guard may use). */
export function conditionVariableIds(c: Condition, out: string[] = []): string[] {
  if (c.type === "not") return conditionVariableIds(c.item, out);
  if (c.type === "and" || c.type === "or") {
    c.items.forEach((i) => conditionVariableIds(i, out));
    return out;
  }
  for (const op of [c.left, c.right]) if (op.type === "variable") out.push(op.variableId);
  return out;
}

const operandKinds = (c: Condition): string[] => (c.type === "not" ? operandKinds(c.item) : c.type === "and" || c.type === "or" ? c.items.flatMap(operandKinds) : [c.left.type, c.right.type]);

/** What is wrong with a guard's condition for use in the router, or `null`. Only global variables are readable there. */
export function guardConditionError(doc: ProjectDocument, condition: Condition): string | null {
  if (operandKinds(condition).some((k) => k === "event" || k === "output")) return "A guard can only compare values and global variables";
  for (const id of conditionVariableIds(condition)) {
    const v = getVariable(doc, id);
    if (!v) return "The condition uses a variable that does not exist";
    if (v.scope.type !== "app") return `"${v.name}" is not a global variable: the router can only read global ones`;
  }
  const home = doc.screens[0];
  if (!home) return null;
  return flowErrors(doc, singleNodeFlow({ type: "if", condition }), { owner: { screenId: home.id }, event: "none" })[0] ?? null;
}

const plainScreen = (doc: ProjectDocument, id: string, what: string): string | null => {
  const screen = doc.screens.find((s) => s.id === id);
  if (!screen) return `${what} does not exist`;
  if (screen.route && routeParams(screen.route).length > 0) return `${what} cannot have route parameters`;
  return null;
};

/** Problems of one guard (its own fields and references); `null` when it is fine. */
export function guardError(doc: ProjectDocument, guard: Guard): string | null {
  const redirect = plainScreen(doc, guard.redirectTo, "The redirect screen");
  if (redirect) return redirect;
  const unknown = guard.scope.screenIds.find((id) => !doc.screens.some((s) => s.id === id));
  if (unknown) return "The scope lists a screen that does not exist";
  if (guard.scope.mode === "only" && guard.scope.screenIds.length === 0) return "Choose at least one screen for this guard, or cover all screens";
  if (!doc.screens.some((s) => s.id !== guard.redirectTo && guardCovers(guard, s.id))) return "This guard covers no screen other than its redirect target";
  return guardConditionError(doc, guard.condition);
}

/** Every routing problem of the project, for the document invariants. */
export function routingProblems(doc: ProjectDocument): { path: string; message: string }[] {
  const routing = doc.routing;
  if (!routing) return [];
  const out: { path: string; message: string }[] = [];
  const ids = new Set<string>();
  routing.guards.forEach((g, i) => {
    if (ids.has(g.id)) out.push({ path: `routing.guards[${i}].id`, message: `duplicate guard id "${g.id}"` });
    ids.add(g.id);
    const error = guardError(doc, g);
    if (error) out.push({ path: `routing.guards[${i}]`, message: `guard "${g.name}": ${error}` });
  });
  for (const [key, label] of [["notFoundScreenId", "The 404 screen"], ["errorScreenId", "The error screen"]] as const) {
    const id = routing[key];
    if (id) {
      const error = plainScreen(doc, id, label);
      if (error) out.push({ path: `routing.${key}`, message: error });
    }
  }
  return out;
}
