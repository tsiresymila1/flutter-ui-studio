import { setPathValue } from "./components";
import type { Condition } from "./flow-model";
import { conditionProblems } from "./flows";
import { applyRules, controlTakesRules, resolveRulePath, type RuleTarget } from "./rules";
import { visibilityHolds, type PartVisibility, type PropRule } from "./visibility";
import { SCAFFOLD_PARTS, scaffoldSchema, type ScaffoldConfig } from "./scaffold";
import type { UseOwner } from "./state";
import type { ProjectDocument } from "./types";

/**
 * Conditional UI for the screen chrome. Every part (and every list item) of the scaffold can hold a `visibleWhen`
 * condition; these helpers name the places, read and write them, and check them. The model itself lives in `scaffold.ts`.
 */

/** Scaffold parts that can be shown conditionally as a whole. */
export const CONDITIONAL_PARTS = ["appBar", "drawer", "endDrawer", "fab", "bottomNav", "bottomAppBar"] as const;
export type ConditionalPart = (typeof CONDITIONAL_PARTS)[number];

/** Pieces of a part that are not list items: the app bar's title and back/menu button, a drawer's header. */
export type PartSlot = "title" | "leading" | "header";
/** Lists whose items can be conditional. */
export type PartList = "actions" | "tabs" | "items";

/** One place of the scaffold that can hold a condition: a whole part, a slot of it, or one item of one of its lists. */
export type ScaffoldConditionTarget = { part: ConditionalPart; slot?: PartSlot; list?: PartList; index?: number };

const SLOT_KEY: Record<PartSlot, string> = { title: "titleVisibleWhen", leading: "leadingVisibleWhen", header: "headerVisibleWhen" };
const SLOTS_OF: Partial<Record<ConditionalPart, PartSlot[]>> = { appBar: ["title", "leading"], drawer: ["header"], endDrawer: ["header"] };
const LISTS_OF: Record<ConditionalPart, PartList[]> = { appBar: ["actions", "tabs"], drawer: ["items"], endDrawer: ["items"], fab: [], bottomNav: ["items"], bottomAppBar: ["items"] };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The object that holds the target's condition and the key it is stored under, or `null` when the target does not exist. */
export function conditionHolder(scaffold: Record<string, unknown> | undefined, target: ScaffoldConditionTarget): { holder: Record<string, unknown>; key: string } | null {
  const part = scaffold?.[target.part];
  if (!isRecord(part)) return null;
  if (target.list !== undefined) {
    if (!LISTS_OF[target.part].includes(target.list)) return null;
    const item = Array.isArray(part[target.list]) ? (part[target.list] as unknown[])[target.index ?? -1] : undefined;
    return isRecord(item) ? { holder: item, key: "visibleWhen" } : null;
  }
  if (target.slot !== undefined) return SLOTS_OF[target.part]?.includes(target.slot) ? { holder: part, key: SLOT_KEY[target.slot] } : null;
  return { holder: part, key: "visibleWhen" };
}

/** The condition of a target, if it has one. */
export function getConditionOf(scaffold: ScaffoldConfig | undefined, target: ScaffoldConditionTarget): PartVisibility | undefined {
  const at = conditionHolder(scaffold as Record<string, unknown> | undefined, target);
  return at && isRecord(at.holder[at.key]) ? (at.holder[at.key] as PartVisibility) : undefined;
}

const PART_LABEL: Record<ConditionalPart, string> = { appBar: "App bar", drawer: "Drawer", endDrawer: "End drawer", fab: "Floating action button", bottomNav: "Bottom navigation", bottomAppBar: "Bottom app bar" };
const LIST_LABEL: Record<PartList, string> = { actions: "action", tabs: "tab", items: "item" };
const SLOT_LABEL: Record<PartSlot, string> = { title: "title", leading: "back/menu button", header: "header" };

/** Human name of a target: "App bar", "App bar title", "Drawer item 2". */
export function conditionTargetLabel(target: ScaffoldConditionTarget): string {
  if (target.list !== undefined) return `${PART_LABEL[target.part]} ${LIST_LABEL[target.list]} ${(target.index ?? 0) + 1}`;
  if (target.slot !== undefined) return `${PART_LABEL[target.part]} ${SLOT_LABEL[target.slot]}`;
  return PART_LABEL[target.part];
}

/** Every target of `scaffold` that has a condition, in reading order. */
export function scaffoldConditionTargets(scaffold: ScaffoldConfig | undefined): ScaffoldConditionTarget[] {
  const out: ScaffoldConditionTarget[] = [];
  if (!scaffold) return out;
  for (const part of CONDITIONAL_PARTS) {
    const value = scaffold[part] as Record<string, unknown> | undefined;
    if (!value) continue;
    if (getConditionOf(scaffold, { part })) out.push({ part });
    for (const slot of SLOTS_OF[part] ?? []) if (getConditionOf(scaffold, { part, slot })) out.push({ part, slot });
    for (const list of LISTS_OF[part]) {
      const items = value[list];
      if (Array.isArray(items)) items.forEach((_, index) => getConditionOf(scaffold, { part, list, index }) && out.push({ part, list, index }));
    }
  }
  return out;
}

export const hasScaffoldConditions = (scaffold: ScaffoldConfig | undefined): boolean => scaffoldConditionTargets(scaffold).length > 0;

/** Targets of `part` that have a condition (the part itself, its slots and its items): used for the badge of a section. */
export const conditionCountOf = (scaffold: ScaffoldConfig | undefined, part: ConditionalPart): number => scaffoldConditionTargets(scaffold).filter((t) => t.part === part).length;

/** The first problem of the conditions of a scaffold (variables in scope, comparable types, conditional values), or `null`. */
export function scaffoldConditionError(doc: ProjectDocument, scaffold: ScaffoldConfig | undefined, owner: UseOwner): string | null {
  for (const target of scaffoldConditionTargets(scaffold)) {
    const condition = getConditionOf(scaffold, target);
    const problem = condition ? conditionProblems(doc, condition.when, owner)[0] : undefined;
    if (problem) return `${conditionTargetLabel(target)}: ${problem}`;
  }
  for (const [path, rules] of Object.entries(scaffold?.propRules ?? {})) {
    const target = scaffoldRuleTarget(path);
    if (typeof target === "string") return target;
    for (const [i, rule] of rules.entries()) {
      const at = `${target.label} rule ${i + 1}`;
      const problem = conditionProblems(doc, rule.when, owner)[0];
      if (problem) return `${at}: ${problem}`;
      const valueProblem = scaffoldRuleValueError(scaffold, path, rule);
      if (valueProblem) return `${at}: ${valueProblem}`;
    }
  }
  return null;
}

/* ------------------------------------------------------- conditional values */

/** Every editable field of the chrome as one descriptor: `appBar`, `fab`, ... are objects, `backgroundColor` a color. */
const SCAFFOLD_DESCRIPTORS = [
  ...SCAFFOLD_PARTS.map((part) => ({ path: part.key as string, label: part.label, control: { kind: "object", fields: part.fields } as const })),
  { path: "backgroundColor", label: "Page background", control: { kind: "color" } as const, optional: true, initial: { hex: "#FFFFFF" } },
];

/** What `path` (`appBar.actions.0.color`, `backgroundColor`) of a screen's scaffold is, or why it cannot change with conditions. */
export function scaffoldRuleTarget(path: string): RuleTarget | string {
  const [head] = path.split(".");
  // A whole part is added or removed, not switched by a condition (use the part's visibility for that).
  if (path === head && head !== "backgroundColor") return "A whole part cannot change with conditions: use its visibility, or a condition on one of its fields";
  const target = resolveRulePath(SCAFFOLD_DESCRIPTORS, path);
  if (!target) return `"${path}" is not an editable field of the screen chrome`;
  if (!controlTakesRules(target.control)) return `${target.label} cannot change with conditions (actions run flows: use an If block)`;
  return target;
}

/** Why `rule.value` is not valid for `path` of the scaffold, or `null`: the scaffold is re-validated with the value applied. */
export function scaffoldRuleValueError(scaffold: ScaffoldConfig | undefined, path: string, rule: PropRule): string | null {
  const { propRules: _own, ...base } = (scaffold ?? {}) as Record<string, unknown>;
  void _own;
  const parsed = scaffoldSchema.safeParse(setPathValue(base, path, rule.value));
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  return `${issue.path.length ? `${issue.path.join(".")}: ` : ""}${issue.message}`;
}

/** The part (or `backgroundColor`) a rule path starts with. */
export const rulePartOf = (path: string): string => path.split(".")[0];

/** Whether a bottom navigation item at `index` is shown given which conditions hold: its position among the shown ones, or `null` when hidden. */
export function visibleIndexOf(shown: readonly boolean[], index: number): number | null {
  if (!shown[index]) return null;
  return shown.slice(0, index).filter(Boolean).length;
}

/**
 * The selected index over the items that are shown: the selected item's position among them, or the first one while
 * the selected item itself is hidden.
 */
export function visibleSelectedIndex(shown: readonly boolean[], selectedIndex: number): number {
  return visibleIndexOf(shown, selectedIndex) ?? 0;
}

/**
 * What the screen chrome looks like while `holds` decides each condition (the canvas passes the variables' initial values):
 * parts and items whose condition fails are removed, the selected bottom navigation index follows the items that remain,
 * a hidden title or drawer header becomes empty and a hidden back/menu button is switched off. Conditions stay on what remains.
 */
export function applyScaffoldConditions(declared: ScaffoldConfig, holds: (condition: Condition) => boolean): ScaffoldConfig {
  const shown = (v: PartVisibility | undefined): boolean => visibilityHolds(v, holds);
  // Conditional values first (they may change what is shown, e.g. a title), then visibility.
  const scaffold = applyRules(declared as Record<string, unknown>, declared.propRules, holds, declared.propElse) as ScaffoldConfig;
  const out: ScaffoldConfig = { ...scaffold };
  for (const part of CONDITIONAL_PARTS) if (out[part] && !shown(out[part]?.visibleWhen)) delete out[part];
  if (out.appBar) {
    const bar = out.appBar;
    out.appBar = {
      ...bar,
      ...(shown(bar.titleVisibleWhen) ? {} : { title: "" }),
      ...(shown(bar.leadingVisibleWhen) ? {} : { automaticallyImplyLeading: false }),
      actions: bar.actions.filter((a) => shown(a.visibleWhen)),
      ...(bar.tabs ? { tabs: bar.tabs.filter((t) => shown(t.visibleWhen)) } : {}),
    };
  }
  for (const key of ["drawer", "endDrawer"] as const) {
    const drawer = out[key];
    if (drawer) out[key] = { ...drawer, ...(shown(drawer.headerVisibleWhen) ? {} : { title: "" }), items: drawer.items.filter((i) => shown(i.visibleWhen)) };
  }
  if (out.bottomNav) {
    const nav = out.bottomNav;
    const flags = nav.items.map((i) => shown(i.visibleWhen));
    out.bottomNav = { ...nav, items: nav.items.filter((_, i) => flags[i]), selectedIndex: visibleSelectedIndex(flags, nav.selectedIndex) };
  }
  if (out.bottomAppBar) out.bottomAppBar = { ...out.bottomAppBar, items: out.bottomAppBar.items.filter((i) => shown(i.visibleWhen)) };
  return out;
}
