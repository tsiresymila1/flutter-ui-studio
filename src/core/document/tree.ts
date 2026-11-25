import { createId } from "./ids";
import type { ProjectDocument, ScreenDocument, WidgetNode } from "./types";

/** Depth-first, pre-order traversal. Return `false` from `visit` to stop early. */
export function walkNodes(
  root: WidgetNode,
  visit: (node: WidgetNode, parent: WidgetNode | null, index: number) => void | boolean,
): void {
  const go = (node: WidgetNode, parent: WidgetNode | null, index: number): boolean => {
    if (visit(node, parent, index) === false) return false;
    for (let i = 0; i < node.children.length; i += 1) {
      if (!go(node.children[i], node, i)) return false;
    }
    return true;
  };
  go(root, null, 0);
}

export function findNode(root: WidgetNode, id: string): WidgetNode | null {
  let found: WidgetNode | null = null;
  walkNodes(root, (node) => {
    if (node.id === id) {
      found = node;
      return false;
    }
  });
  return found;
}

export type NodeLocation = { node: WidgetNode; parent: WidgetNode | null; index: number };

export function locateNode(root: WidgetNode, id: string): NodeLocation | null {
  let result: NodeLocation | null = null;
  walkNodes(root, (node, parent, index) => {
    if (node.id === id) {
      result = { node, parent, index };
      return false;
    }
  });
  return result;
}

/** IDs from the root down to (and including) `id`; empty if not found. */
export function getNodePath(root: WidgetNode, id: string): string[] {
  const path: string[] = [];
  const go = (node: WidgetNode): boolean => {
    path.push(node.id);
    if (node.id === id) return true;
    for (const child of node.children) if (go(child)) return true;
    path.pop();
    return false;
  };
  return go(root) ? path : [];
}

export function collectNodeIds(root: WidgetNode): string[] {
  const ids: string[] = [];
  walkNodes(root, (n) => void ids.push(n.id));
  return ids;
}

export function countNodes(root: WidgetNode): number {
  let count = 0;
  walkNodes(root, () => void (count += 1));
  return count;
}

export function isDescendantOrSelf(root: WidgetNode, ancestorId: string, id: string): boolean {
  const ancestor = findNode(root, ancestorId);
  return ancestor ? findNode(ancestor, id) !== null : false;
}

/** Returns a deep copy of the subtree where every node has a fresh ID. Input is not mutated. */
export function regenerateIds(node: WidgetNode): WidgetNode {
  return {
    ...structuredCloneNode(node),
    id: createId("node"),
    children: node.children.map(regenerateIds),
  };
}

function structuredCloneNode(node: WidgetNode): WidgetNode {
  // props/raw/editor are plain JSON; children are replaced by the caller.
  return structuredClone({ ...node, children: [] }) as WidgetNode;
}

export function getScreen(doc: ProjectDocument, screenId: string): ScreenDocument | null {
  return doc.screens.find((s) => s.id === screenId) ?? null;
}

export type ProjectNodeLocation = NodeLocation & { owner: { kind: "screen" | "component"; id: string } };

/** Finds a node anywhere in the project (screens first, then component definitions). */
export function locateNodeInProject(doc: ProjectDocument, nodeId: string): ProjectNodeLocation | null {
  for (const screen of doc.screens) {
    const loc = locateNode(screen.root, nodeId);
    if (loc) return { ...loc, owner: { kind: "screen", id: screen.id } };
  }
  for (const component of doc.components) {
    const loc = locateNode(component.root, nodeId);
    if (loc) return { ...loc, owner: { kind: "component", id: component.id } };
  }
  return null;
}
