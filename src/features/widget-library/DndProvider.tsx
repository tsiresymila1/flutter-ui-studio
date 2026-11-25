"use client";

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type Modifier,
} from "@dnd-kit/core";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { commitDrop } from "@/features/editor/actions";
import { activeRootNodeId, useEditorStore } from "@/features/editor/store";
import { isSubjectData } from "./drag-source";
import { describeSpot, resolveDrop, type DragSubject, type DropZone } from "./drop";
import type { LibraryDragData } from "./WidgetLibrary";

function isLibraryData(data: unknown): data is LibraryDragData {
  return typeof data === "object" && data !== null && (data as { kind?: unknown }).kind === "library-widget";
}

function subjectOf(data: unknown): DragSubject | null {
  if (isLibraryData(data)) return { kind: "widget", type: data.widgetType };
  if (isSubjectData(data)) return data.subject;
  return null;
}

/** The drag overlay sits under the pointer, so always inspect the whole element stack, not just the top element. */
function isOverCanvas(x: number, y: number): boolean {
  return document.elementsFromPoint(x, y).some((el) => el.getAttribute("data-testid") === "canvas-viewport");
}

type Hit = { source: "canvas" | "tree"; targetId: string | null; zone: DropZone; lenient: boolean };

/** Thickness of the "before/after" band at the edge of a hovered element, in screen pixels. */
const EDGE_BAND = 14;

function zoneAlong(start: number, size: number, at: number, band: number): DropZone {
  const edge = Math.min(band, size / 2);
  if (at < start + edge) return "before";
  if (at > start + size - edge) return "after";
  return "inside";
}

/** What the pointer is over: a Layers row (with an insertion zone), a canvas node, or nothing droppable. */
function hitTest(x: number, y: number, subject: DragSubject): Hit | null {
  const stack = document.elementsFromPoint(x, y);
  for (const el of stack) {
    const row = el.closest("[data-layer-id]");
    if (row) {
      const rect = row.getBoundingClientRect();
      return { source: "tree", targetId: row.getAttribute("data-layer-id"), zone: zoneAlong(rect.top, rect.height, y, rect.height * 0.28), lenient: true };
    }
    if (el.closest('[role="tree"]')) return { source: "tree", targetId: null, zone: "inside", lenient: false };
  }
  for (const el of stack) {
    if (el.closest('[data-testid="screen-content"]') === null) continue;
    const node = el.closest("[data-node-id]");
    const id = node?.getAttribute("data-node-id");
    if (!node || !id) continue;
    const rect = node.getBoundingClientRect();
    // Siblings of a Row sit side by side, so its edge bands are horizontal.
    const horizontal = node.parentElement?.closest("[data-node-id]")?.getAttribute("data-node-type") === "Row";
    const zone = horizontal ? zoneAlong(rect.left, rect.width, x, EDGE_BAND) : zoneAlong(rect.top, rect.height, y, EDGE_BAND);
    return { source: "canvas", targetId: id, zone, lenient: true };
  }
  // New widgets may land on the empty canvas (appended to the root); moving an existing one needs a real target.
  return subject.kind !== "node" && isOverCanvas(x, y) ? { source: "canvas", targetId: null, zone: "inside", lenient: false } : null;
}

/** Keeps the drag label next to the pointer even when the dragged region (canvas, tree) is far larger than a label. */
const followPointer: Modifier = ({ transform, activatorEvent, draggingNodeRect }) => {
  if (!draggingNodeRect || !activatorEvent || !("clientX" in activatorEvent)) return transform;
  const e = activatorEvent as PointerEvent;
  return { ...transform, x: transform.x + e.clientX - draggingNodeRect.left + 14, y: transform.y + e.clientY - draggingNodeRect.top + 14 };
};

export function EditorDndProvider({ children }: { children: ReactNode }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const pointer = useRef({ x: 0, y: 0 });
  const subjectRef = useRef<DragSubject | null>(null);
  const [label, setLabel] = useState<{ text: string; valid: boolean } | null>(null);
  const setDropFeedback = useEditorStore((s) => s.setDropFeedback);

  const clear = () => {
    setDropFeedback(null);
    setLabel(null);
  };

  const resolve = () => {
    const subject = subjectRef.current;
    if (!subject) return null;
    const st = useEditorStore.getState();
    const hit = hitTest(pointer.current.x, pointer.current.y, subject);
    if (!hit) return null;
    const spot = resolveDrop(st.history.present, activeRootNodeId(st), subject, hit.targetId, hit.zone, hit.lenient);
    return { subject, hit, spot };
  };

  const evaluate = () => {
    const found = resolve();
    if (!found) return clear();
    const { subject, hit, spot } = found;
    if (spot.ok) {
      const row = hit.targetId ? { targetId: hit.targetId, placement: spot.placement } : undefined;
      setDropFeedback({ nodeId: spot.parentId, valid: true, reason: null, row });
      setLabel({ text: describeSpot(spot, subject), valid: true });
    } else {
      setDropFeedback(hit.targetId ? { nodeId: hit.targetId, valid: false, reason: spot.reason, row: { targetId: hit.targetId, placement: "inside" } } : null);
      setLabel({ text: spot.reason, valid: false });
    }
  };

  const onStart = (e: DragStartEvent) => {
    const ev = e.activatorEvent;
    if ("clientX" in ev) pointer.current = { x: (ev as PointerEvent).clientX, y: (ev as PointerEvent).clientY };
    subjectRef.current = subjectOf(e.active.data.current);
    // Dragging a node also selects it, as a click on it would.
    if (subjectRef.current?.kind === "node") useEditorStore.getState().select(subjectRef.current.nodeId);
  };

  /* The real pointer position: `DragMoveEvent.delta` already includes the label-follow modifier, so it cannot be used. */
  useEffect(() => {
    const track = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener("pointermove", track);
    return () => window.removeEventListener("pointermove", track);
  }, []);

  const onMove = () => evaluate();

  const onEnd = () => {
    const found = resolve();
    clear();
    subjectRef.current = null;
    if (found?.spot.ok) commitDrop(found.subject, found.spot.parentId, found.spot.index);
    else if (found && found.spot.ok === false) useEditorStore.getState().notify("error", found.spot.reason);
  };

  const onCancel = () => {
    clear();
    subjectRef.current = null;
  };

  return (
    <DndContext sensors={sensors} modifiers={[followPointer]} onDragStart={onStart} onDragMove={onMove} onDragEnd={onEnd} onDragCancel={onCancel}>
      {children}
      <DragOverlay dropAnimation={null} style={{ width: "auto", height: "auto" }}>
        {label && (
          <div
            role="status"
            className="pointer-events-none w-max max-w-[260px] rounded-md px-2 py-1 text-xs font-medium shadow-lg"
            style={{ background: label.valid ? "var(--studio-ok)" : "var(--studio-danger)", color: "#06120b" }}
          >
            {label.text}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
