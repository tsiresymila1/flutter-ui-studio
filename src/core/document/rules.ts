import { getPathValue, setPathValue } from "./components";
import type { PropertyControl } from "./registry";
import type { PropRule, PropRules } from "./visibility";
import type { Condition } from "./flow-model";

/**
 * Conditional values, independent of where they live. A rule set is `path -> rules` over a plain JSON container
 * (a widget's props, a component instance's overrides, a custom widget's values, a screen's scaffold). Paths are dotted and
 * address list items by index (`style.fontSize`, `decoration.boxShadow.0.blurRadius`, `appBar.actions.1.color`).
 * This file holds what is common: resolving a path to its control, seeding a first rule, re-indexing paths when a list
 * changes, and applying the rules (what the canvas shows). Per-container checks live in `conditional.ts` / `scaffold-conditions.ts`.
 */

/* ------------------------------------------------------------------ targets */

/** What a rule path points at: the control that edits it (and the rule's value) and whether it can be unset. */
export type RuleTarget = {
  label: string;
  control: PropertyControl;
  /** The value may be missing (an optional property): with no rule matching, the Flutter default applies. */
  unset: boolean;
  /** The value used when the property is turned on (optional properties). */
  initial?: unknown;
};

/** Controls whose values are not plain data: actions (use a flow / the If block), variable bindings, sample rows, imported images. */
const NO_RULE_KINDS: ReadonlySet<string> = new Set(["action", "variable", "stateVariable", "dataset", "asset"]);
export const controlTakesRules = (control: PropertyControl): boolean => !NO_RULE_KINDS.has(control.kind);

export const RULE_SIDES = ["top", "right", "bottom", "left"] as const;
export const RULE_CORNERS = ["topLeft", "topRight", "bottomRight", "bottomLeft"] as const;
const isIndex = (key: string): boolean => /^\d+$/.test(key);

function descend(control: PropertyControl, label: string, segments: readonly string[], unset: boolean, initial: unknown): RuleTarget | null {
  if (segments.length === 0) return { label, control, unset, initial };
  const [head, ...rest] = segments;
  switch (control.kind) {
    case "object": {
      const field = control.fields.find((f) => f.key === head);
      return field ? descend(field.control, `${label} ${field.label.toLowerCase()}`, rest, field.optional === true, field.initial) : null;
    }
    case "list": {
      if (!isIndex(head)) return null;
      const item: PropertyControl = { kind: "object", fields: control.item };
      return descend(item, `${label} ${control.itemLabel.toLowerCase()} ${Number(head) + 1}`, rest, false, control.initialItem);
    }
    case "edgeInsets":
      return rest.length === 0 && (RULE_SIDES as readonly string[]).includes(head) ? { label: `${label} ${head}`, control: { kind: "number", min: 0, step: 1 }, unset: false } : null;
    case "radius":
      return rest.length === 0 && (RULE_CORNERS as readonly string[]).includes(head) ? { label: `${label} ${head}`, control: { kind: "number", min: 0, step: 1 }, unset: false } : null;
    default:
      return null;
  }
}

type PathDescriptor = { path: string; label: string; control: PropertyControl; optional?: boolean; initial?: unknown };

/** Resolves `path` against a list of property descriptors (`path` may go inside the control of one: an object field, a list item, a side). */
export function resolveRulePath(descriptors: readonly PathDescriptor[], path: string): RuleTarget | null {
  let best: PathDescriptor | null = null;
  for (const d of descriptors) if ((path === d.path || path.startsWith(`${d.path}.`)) && (!best || d.path.length > best.path.length)) best = d;
  if (!best) return null;
  const rest = path === best.path ? [] : path.slice(best.path.length + 1).split(".");
  return descend(best.control, best.label, rest, best.optional === true, best.initial);
}

/** A value to start a rule from, when the property has none to copy: `initial` of the field, else a neutral value of the control's kind. */
export function controlDefault(control: PropertyControl, textStyleIds: readonly string[] = []): unknown {
  switch (control.kind) {
    case "text":
      return "";
    case "number": {
      const base = control.min !== undefined && control.min > 0 ? control.min : 0;
      return control.max !== undefined ? Math.min(base, control.max) : base;
    }
    case "select":
      return control.options[0]?.value;
    case "boolean":
      return true;
    case "color":
      return { hex: "#000000" };
    case "dimension":
      return 0;
    case "edgeInsets":
      return { top: 0, right: 0, bottom: 0, left: 0 };
    case "radius":
      return 0;
    case "icon":
      return "star";
    case "strings":
      return [control.initialItem];
    case "textStyleToken":
      return textStyleIds[0];
    case "object": {
      const out: Record<string, unknown> = {};
      for (const field of control.fields) if (!field.optional) out[field.key] = field.initial !== undefined ? structuredClone(field.initial) : controlDefault(field.control, textStyleIds);
      return out;
    }
    case "list":
      return [structuredClone(control.initialItem)];
    default:
      return undefined;
  }
}

/** The value a new rule starts with: the property's current value, else its `initial`, else a neutral value. */
export function ruleSeed(target: RuleTarget, current: unknown, textStyleIds: readonly string[] = []): unknown {
  if (current !== undefined) return structuredClone(current);
  // A theme text style is chosen from the theme: its "unset" initial value ("") is not one.
  if (target.control.kind === "textStyleToken") return textStyleIds[0];
  if (target.initial !== undefined) return structuredClone(target.initial);
  return controlDefault(target.control, textStyleIds);
}

/* ------------------------------------------------------------------ re-index */

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Rule paths follow list items by index. When an item was removed between `before` and `after`, rules on the later items move down
 * one place and rules on the removed one are dropped (so a rule stays with its item). Containers that did not shrink are left alone.
 */
export function reindexRules(rules: PropRules, before: unknown, after: unknown): PropRules {
  const out: PropRules = {};
  outer: for (const [path, list] of Object.entries(rules)) {
    const segments = path.split(".");
    let b: unknown = before;
    let a: unknown = after;
    const next: string[] = [];
    for (const seg of segments) {
      if (Array.isArray(b) && Array.isArray(a) && isIndex(seg)) {
        const before = b as unknown[];
        const after = a as unknown[];
        const index = Number(seg);
        let target = index;
        if (after.length === before.length - 1) {
          const removed = before.findIndex((item, i) => i >= after.length || !same(item, after[i]));
          const at = removed === -1 ? before.length - 1 : removed;
          if (index === at) continue outer;
          target = index > at ? index - 1 : index;
        }
        next.push(String(target));
        b = before[index];
        a = after[target];
      } else {
        next.push(seg);
        b = Array.isArray(b) || typeof b !== "object" || b === null ? undefined : (b as Record<string, unknown>)[seg];
        a = Array.isArray(a) || typeof a !== "object" || a === null ? undefined : (a as Record<string, unknown>)[seg];
      }
    }
    const key = next.join(".");
    out[key] = [...(out[key] ?? []), ...list];
  }
  return out;
}

/** Keeps the rules whose paths and values are still valid for the (edited) container; `check` returns a problem or `null`. */
export function pruneRules(rules: PropRules, check: (path: string, rule: PropRule) => string | null): PropRules {
  const out: PropRules = {};
  for (const [path, list] of Object.entries(rules)) {
    const kept = list.filter((r) => check(path, r) === null);
    if (kept.length > 0) out[path] = kept;
  }
  return out;
}

/* ---------------------------------------------------------------- evaluation */

/** The container with each path set to the value of its first rule whose condition holds (what the canvas shows). Same object when nothing matched. */
export function applyRules<T extends Record<string, unknown>>(container: T, rules: PropRules | undefined, holds: (c: Condition) => boolean, elseValues?: Record<string, { value: unknown }> | undefined): T {
  const paths = new Set([...Object.keys(rules ?? {}), ...Object.keys(elseValues ?? {})]);
  if (paths.size === 0) return container;
  let out: Record<string, unknown> = container;
  for (const path of paths) {
    const match = rules?.[path]?.find((r) => holds(r.when));
    if (match) out = setPathValue(out, path, structuredClone(match.value));
    else if (elseValues?.[path]) out = setPathValue(out, path, structuredClone(elseValues[path].value));
  }
  return out as T;
}

/** Whether a path still resolves to something in the container (a list item that was removed does not). */
export const pathExists = (container: unknown, path: string): boolean => getPathValue(container, path) !== undefined;
