import { createCustomWidgetNode, createInstanceNode, insertNode, moveNode, type CommandResult } from "@/core/commands";
import { createWidgetNode, getCustomWidget, locateNodeInProject, type ProjectDocument, type WidgetType } from "@/core/document";

/** What is being dragged: a new widget, a new component instance, or an existing node. */
export type DragSubject =
  /** `props` are merged over the widget's defaults (e.g. an Image created from an asset). */
  | { kind: "widget"; type: WidgetType; props?: Record<string, unknown> }
  | { kind: "component"; componentId: string }
  | { kind: "customWidget"; widgetId: string }
  | { kind: "node"; nodeId: string };

/** Where the pointer is relative to the drop target: its top/left edge, its body, or its bottom/right edge. */
export type DropZone = "before" | "inside" | "after";

export type DropPlacement = "before" | "inside" | "after";

export type DropSpot =
  | { ok: true; parentId: string; index: number; /** Where the subject lands relative to the pointed node. */ placement: DropPlacement }
  | { ok: false; reason: string };

type Candidate = { parentId: string; index: number; placement: DropPlacement };

/** The command that would perform the drop; used both to validate a spot (dry run) and to commit it. */
export function dropCommand(subject: DragSubject, parentId: string, index: number): (doc: ProjectDocument) => CommandResult {
  return (doc) => {
    if (subject.kind === "node") return moveNode(doc, { nodeId: subject.nodeId, newParentId: parentId, index });
    if (subject.kind === "customWidget") {
      const def = getCustomWidget(doc, subject.widgetId);
      return def ? insertNode(doc, { parentId, node: createCustomWidgetNode(def), index }) : { ok: false, error: { code: "not-found", message: "Custom widget not found" } };
    }
    const created = subject.kind === "widget" ? createWidgetNode(subject.type) : createInstanceNode(subject.componentId);
    const node = subject.kind === "widget" && subject.props && created.type !== "Unsupported" ? ({ ...created, props: { ...created.props, ...subject.props } } as typeof created) : created;
    return insertNode(doc, { parentId, node, index });
  };
}

/** `moveNode` indexes the child list *after* the node is removed from its old slot. */
function adjustForRemoval(doc: ProjectDocument, subject: DragSubject, parentId: string, index: number): number {
  if (subject.kind !== "node") return index;
  const source = locateNodeInProject(doc, subject.nodeId);
  return source?.parent?.id === parentId && source.index < index ? index - 1 : index;
}

/**
 * Resolves where `subject` lands when the pointer is on `targetId` in `zone`.
 * The explicit zone is tried first; with `lenient` the "inside, else after" fallback follows, which is what
 * free-form dragging on the canvas wants. With no target the active root receives the subject at the end.
 */
export function resolveDrop(
  doc: ProjectDocument,
  rootId: string,
  subject: DragSubject,
  targetId: string | null,
  zone: DropZone,
  lenient: boolean,
): DropSpot {
  const target = locateNodeInProject(doc, targetId ?? rootId);
  if (!target) return { ok: false, reason: targetId ? "Target not found" : "No active screen" };

  if (subject.kind === "node" && target.node.id === subject.nodeId) return { ok: false, reason: "A widget cannot be dropped onto itself" };

  const candidates: Candidate[] = [];
  const inside: Candidate = { parentId: target.node.id, index: target.node.children.length, placement: "inside" };
  const sibling = (offset: 0 | 1, placement: "before" | "after"): Candidate | null =>
    target.parent ? { parentId: target.parent.id, index: target.index + offset, placement } : null;

  if (!targetId || !target.parent) candidates.push(inside);
  else {
    const first = zone === "inside" ? inside : sibling(zone === "before" ? 0 : 1, zone === "before" ? "before" : "after");
    if (first) candidates.push(first);
    if (lenient || zone === "inside") {
      candidates.push(inside);
      const after = sibling(1, "after");
      if (after) candidates.push(after);
    }
  }

  let firstReason: string | null = null;
  for (const c of candidates) {
    const index = adjustForRemoval(doc, subject, c.parentId, c.index);
    const result = dropCommand(subject, c.parentId, index)(doc);
    if (result.ok) return { ok: true, parentId: c.parentId, index, placement: c.placement };
    firstReason ??= result.error.message;
  }
  return { ok: false, reason: firstReason ?? "No valid place for this widget" };
}

export function describeSpot(spot: Extract<DropSpot, { ok: true }>, subject: DragSubject): string {
  const verb = subject.kind === "node" ? "Move" : "Add";
  return spot.placement === "inside" ? `${verb} inside` : spot.placement === "before" ? `${verb} before` : `${verb} after`;
}
