import { isWidgetType, propsSchemas } from "./props";
import { getWidgetDefinition } from "./registry";
import { builtinSlotsOf, isBuiltinSlotType } from "./builtin-slots";
import type { WidgetType } from "./props";
import type { WidgetNode } from "./types";

/**
 * Why `childType` cannot be placed directly inside `parent`, or `null` if it can.
 * `existingChildren` is the number of children `parent` would already have (exclude a node being moved).
 */
export function getPlacementError(parent: WidgetNode, childType: string, existingChildren: number): string | null {
  if (parent.type === "Unsupported") return "Unsupported widgets cannot receive children";
  // An instance's children go into its component's slot; that needs the component, so commands check it (`slotChildError`).
  if (parent.type === "ComponentInstance") return null;
  // A custom widget takes content only through its widget props, which are `SlotContent` blocks.
  if (parent.type === "CustomWidget") return childType === "SlotContent" ? null : "Custom widgets take content through their widget props: use the slot rows in Layers";
  // TextField and ListTile take widgets only through their named slots (`SlotContent` blocks).
  if (isBuiltinSlotType(parent.type)) return childType === "SlotContent" ? null : `${parent.type} takes widgets through its slots (${builtinSlotsOf(parent.type).map((s) => s.label.toLowerCase()).join(", ")}): add a slot in the inspector`;
  const parentDef = getWidgetDefinition(parent.type as WidgetType);
  if (parentDef.childRule === "none") return `${parent.type} cannot have children`;
  if (parentDef.childRule === "single" && existingChildren >= 1) return `${parent.type} already has a child`;
  if (isWidgetType(childType)) {
    const allowed = getWidgetDefinition(childType).allowedParents;
    if (allowed && !allowed.includes(parent.type as WidgetType)) {
      return `${childType} must be placed inside ${allowed.join(" or ")}`;
    }
  }
  return null;
}

/** Validates a whole subtree about to enter the document (props, arity, parents, unique IDs). */
export function validateSubtree(node: WidgetNode, parent: WidgetNode | null): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const visit = (n: WidgetNode, p: WidgetNode | null) => {
    if (seen.has(n.id)) problems.push(`duplicate id "${n.id}" inside subtree`);
    seen.add(n.id);
    if (n.type !== "Unsupported") {
      const res = propsSchemas[n.type].safeParse(n.props);
      if (!res.success) problems.push(`${n.type} props invalid: ${res.error.issues[0]?.message ?? "unknown error"}`);
    }
    if (p) {
      const pos = getPlacementError({ ...p, children: [] }, n.type === "Unsupported" ? n.originalType : n.type, 0);
      if (pos) problems.push(pos);
      if (p.type !== "Unsupported") {
        const rule = getWidgetDefinition(p.type as WidgetType).childRule;
        if (rule === "single" && p.children.length > 1) problems.push(`${p.type} accepts at most one child`);
      }
    }
    n.children.forEach((c) => visit(c, n));
  };
  visit(node, parent);
  return problems;
}
