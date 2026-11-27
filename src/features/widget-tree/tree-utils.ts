import type { ComponentDefinition, CustomWidgetDefinition, WidgetNode } from "@/core/document";

export type TreeRow = {
  node: WidgetNode;
  depth: number;
  parentId: string | null;
  hasChildren: boolean;
  expanded: boolean;
};

/** Rows in document order for every node whose ancestors are all expanded. Order == child order. */
export function flattenVisible(root: WidgetNode, collapsed: ReadonlySet<string>): TreeRow[] {
  const rows: TreeRow[] = [];
  const visit = (node: WidgetNode, depth: number, parentId: string | null) => {
    const hasChildren = node.children.length > 0;
    const expanded = hasChildren && !collapsed.has(node.id);
    rows.push({ node, depth, parentId, hasChildren, expanded });
    if (expanded) node.children.forEach((c) => visit(c, depth + 1, node.id));
  };
  visit(root, 0, null);
  return rows;
}

export type TreeKeyResult = { focusId: string | null; toggle?: { id: string; expand: boolean } };

/** Pure keyboard navigation for a tree (WAI-ARIA tree pattern). */
export function navigateTree(rows: TreeRow[], currentId: string, key: string): TreeKeyResult {
  const i = rows.findIndex((r) => r.node.id === currentId);
  if (i < 0) return { focusId: rows[0]?.node.id ?? null };
  const row = rows[i];
  switch (key) {
    case "ArrowDown":
      return { focusId: rows[Math.min(i + 1, rows.length - 1)].node.id };
    case "ArrowUp":
      return { focusId: rows[Math.max(i - 1, 0)].node.id };
    case "Home":
      return { focusId: rows[0].node.id };
    case "End":
      return { focusId: rows[rows.length - 1].node.id };
    case "ArrowRight":
      if (row.hasChildren && !row.expanded) return { focusId: row.node.id, toggle: { id: row.node.id, expand: true } };
      return { focusId: row.hasChildren ? rows[i + 1].node.id : row.node.id };
    case "ArrowLeft":
      if (row.hasChildren && row.expanded) return { focusId: row.node.id, toggle: { id: row.node.id, expand: false } };
      return { focusId: row.parentId ?? row.node.id };
    default:
      return { focusId: row.node.id };
  }
}

export function describeNode(node: WidgetNode, components: readonly ComponentDefinition[] = [], customWidgets: readonly CustomWidgetDefinition[] = []): string {
  if (node.editor?.name) return node.editor.name;
  if (node.type === "SlotContent") return `Slot · ${node.props.slot}`;
  if (node.type === "CustomWidget") return customWidgets.find((w) => w.id === node.props.widgetId)?.name ?? "Missing custom widget";
  if (node.type === "ComponentInstance") return components.find((c) => c.id === node.props.componentId)?.name ?? "Missing component";
  return node.type === "Unsupported" ? node.originalType : node.type;
}

/** Short secondary text such as a Text widget's content. */
export function nodeHint(node: WidgetNode): string | null {
  if (node.type === "Text") return node.props.text || null;
  if (node.type === "Button") return node.props.label || null;
  if (node.type === "Icon" || node.type === "IconButton") return node.props.icon;
  if (node.type === "TextField") return node.props.labelText ?? node.props.hintText ?? null;
  if (node.type === "ComponentInstance") return "component";
  if (node.type === "CustomWidget") return "custom widget";
  return null;
}
