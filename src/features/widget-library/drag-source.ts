"use client";

import { useDraggable } from "@dnd-kit/core";
import { useState, type PointerEvent as ReactPointerEvent } from "react";
import type { DragSubject } from "./drop";

/** Drag payload of a region whose draggable item is decided at pointer-down (a canvas node, a layer row, a component row). */
export type SubjectDragData = { kind: "subject"; subject: DragSubject | null; pick: (subject: DragSubject | null) => void };

export function isSubjectData(data: unknown): data is SubjectDragData {
  return typeof data === "object" && data !== null && (data as { kind?: unknown }).kind === "subject";
}

/**
 * One draggable for a whole region (canvas, layer tree, component list). `pick` runs at pointer-down and
 * returns what is under the pointer, or `null` when nothing there can be dragged; a `null` drag is ignored
 * by the provider, so plain clicks and text editing keep working.
 */
export function useSubjectDrag(id: string, pick: (target: EventTarget | null) => DragSubject | null) {
  const [data] = useState<SubjectDragData>(() => {
    // dnd-kit reads this same object when the drag starts, so it is updated in place rather than replaced.
    const holder: SubjectDragData = { kind: "subject", subject: null, pick: (subject) => void Object.assign(holder, { subject }) };
    return holder;
  });
  const { listeners, setNodeRef } = useDraggable({ id, data });
  /** Spread onto the region's element: `<div {...bind}>`. */
  return {
    ref: setNodeRef,
    ...listeners,
    onPointerDownCapture: (e: ReactPointerEvent) => {
      data.pick(pick(e.target));
    },
  };
}
