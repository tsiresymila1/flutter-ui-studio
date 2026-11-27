import type { WidgetNode } from "./types";

/**
 * Built-in widgets that take other widgets through named slots, as `SlotContent` children (one widget each):
 * a TextField's `prefix`/`suffix` (a password visibility toggle, a clear button…) and a ListTile's `leading`/`trailing`.
 * A slot wins over the matching icon property.
 */
export const BUILTIN_SLOTS = {
  TextField: [
    { key: "prefix", label: "Prefix", dart: "prefixIcon" },
    { key: "suffix", label: "Suffix", dart: "suffixIcon" },
  ],
  ListTile: [
    { key: "leading", label: "Leading", dart: "leading" },
    { key: "trailing", label: "Trailing", dart: "trailing" },
  ],
} as const;

export type BuiltinSlotType = keyof typeof BUILTIN_SLOTS;
export type BuiltinSlot = (typeof BUILTIN_SLOTS)[BuiltinSlotType][number];

export const isBuiltinSlotType = (type: string): type is BuiltinSlotType => Object.prototype.hasOwnProperty.call(BUILTIN_SLOTS, type);
export const builtinSlotsOf = (type: string): readonly BuiltinSlot[] => (isBuiltinSlotType(type) ? BUILTIN_SLOTS[type] : []);

type Block = Extract<WidgetNode, { type: "SlotContent" }>;
/** The `SlotContent` block of `key` in a built-in widget, if it has one. */
export const builtinSlotBlock = (node: WidgetNode, key: string): Block | undefined => node.children.find((c): c is Block => c.type === "SlotContent" && c.props.slot === key);

/** Layer-3 problems of a built-in widget's children: only its own slots, each at most once, one widget each. */
export function builtinSlotProblems(node: WidgetNode): string[] {
  if (node.type === "Unsupported" || !isBuiltinSlotType(node.type)) return [];
  const allowed = new Set<string>(builtinSlotsOf(node.type).map((s) => s.key));
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const child of node.children) {
    if (child.type !== "SlotContent") problems.push(`${node.type} takes content only through its slots`);
    else if (!allowed.has(child.props.slot)) problems.push(`${node.type} has no slot "${child.props.slot}"`);
    else {
      if (seen.has(child.props.slot)) problems.push(`slot "${child.props.slot}" is filled twice`);
      seen.add(child.props.slot);
      if (child.children.length > 1) problems.push(`the "${child.props.slot}" slot holds a single widget`);
    }
  }
  return problems;
}
