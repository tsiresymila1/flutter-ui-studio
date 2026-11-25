import {
  placementErrorInProject,
  locateNodeInProject,
  type ProjectDocument,
  type WidgetType,
} from "@/core/document";

export type InsertionTarget =
  | { ok: true; parentId: string; index: number; intoTarget: boolean }
  | { ok: false; reason: string };

/**
 * Decides where a new widget of `type` goes when the user points at `targetNodeId` (or nothing).
 * 1. into the target (appended), 2. after the target in its parent, 3. (if `ascend`) after each ancestor in turn.
 * With no target, the active root (screen or component root widget) is used.
 */
export function resolveInsertion(
  doc: ProjectDocument,
  rootId: string,
  type: WidgetType,
  targetNodeId: string | null,
  ascend: boolean,
): InsertionTarget {
  if (!targetNodeId) {
    const root = locateNodeInProject(doc, rootId)?.node;
    if (!root) return { ok: false, reason: "No active screen" };
    const err = placementErrorInProject(doc, root, type, root.children.length);
    return err ? { ok: false, reason: err } : { ok: true, parentId: root.id, index: root.children.length, intoTarget: true };
  }

  const loc = locateNodeInProject(doc, targetNodeId);
  if (!loc) return { ok: false, reason: "Target not found" };

  const intoError = placementErrorInProject(doc, loc.node, type, loc.node.children.length);
  if (!intoError) return { ok: true, parentId: loc.node.id, index: loc.node.children.length, intoTarget: true };

  let current = loc;
  let firstReason: string | null = intoError;
  while (current.parent) {
    const parentLoc = locateNodeInProject(doc, current.parent.id);
    if (!parentLoc) break;
    const err = placementErrorInProject(doc, parentLoc.node, type, parentLoc.node.children.length);
    if (!err) return { ok: true, parentId: parentLoc.node.id, index: current.index + 1, intoTarget: false };
    firstReason = firstReason ?? err;
    if (!ascend) break;
    current = parentLoc;
  }
  return { ok: false, reason: firstReason ?? "No valid place for this widget" };
}
