"use client";

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useRef, useState, type ReactNode } from "react";

import { addWidget } from "@/features/editor/actions";
import { useEditorStore } from "@/features/editor/store";
import type { LibraryDragData } from "./WidgetLibrary";
import { resolveInsertion } from "./insertion";

function isLibraryData(data: unknown): data is LibraryDragData {
  return typeof data === "object" && data !== null && (data as { kind?: unknown }).kind === "library-widget";
}

/** The drag overlay sits under the pointer, so always inspect the whole element stack, not just the top element. */
function isOverCanvas(x: number, y: number): boolean {
  return document.elementsFromPoint(x, y).some((el) => el.getAttribute("data-testid") === "canvas-viewport");
}

/** Node under the pointer, restricted to the canvas screen content. */
function nodeAtPoint(x: number, y: number): string | null {
  for (const el of document.elementsFromPoint(x, y)) {
    if (el.closest('[data-testid="screen-content"]') === null) continue;
    const id = el.closest("[data-node-id]")?.getAttribute("data-node-id");
    if (id) return id;
  }
  return null;
}

export function EditorDndProvider({ children }: { children: ReactNode }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const pointer = useRef({ x: 0, y: 0 });
  const [label, setLabel] = useState<{ text: string; valid: boolean } | null>(null);
  const setDropFeedback = useEditorStore((s) => s.setDropFeedback);

  const evaluate = (type: LibraryDragData["widgetType"]) => {
    const st = useEditorStore.getState();
    const overId = nodeAtPoint(pointer.current.x, pointer.current.y);
    if (!isOverCanvas(pointer.current.x, pointer.current.y)) {
      setDropFeedback(null);
      setLabel(null);
      return;
    }
    const spot = resolveInsertion(st.history.present, st.activeScreenId, type, overId, false);
    if (spot.ok) {
      setDropFeedback({ nodeId: spot.parentId, valid: true, reason: null });
      setLabel({ text: spot.intoTarget ? "Drop to add inside" : "Drop to add after", valid: true });
    } else {
      setDropFeedback(overId ? { nodeId: overId, valid: false, reason: spot.reason } : null);
      setLabel({ text: spot.reason, valid: false });
    }
  };

  const onStart = (e: DragStartEvent) => {
    const ev = e.activatorEvent;
    if ("clientX" in ev) pointer.current = { x: (ev as PointerEvent).clientX, y: (ev as PointerEvent).clientY };
  };

  const onMove = (e: DragMoveEvent) => {
    const ev = e.activatorEvent as PointerEvent;
    if (!("clientX" in ev)) return;
    pointer.current = { x: ev.clientX + e.delta.x, y: ev.clientY + e.delta.y };
    const data = e.active.data.current;
    if (isLibraryData(data)) evaluate(data.widgetType);
  };

  const onEnd = (e: DragEndEvent) => {
    setDropFeedback(null);
    setLabel(null);
    const data = e.active.data.current;
    if (!isLibraryData(data)) return;
    if (!isOverCanvas(pointer.current.x, pointer.current.y)) return;
    addWidget(data.widgetType, nodeAtPoint(pointer.current.x, pointer.current.y), false);
  };

  const onCancel = () => {
    setDropFeedback(null);
    setLabel(null);
  };

  return (
    <DndContext sensors={sensors} onDragStart={onStart} onDragMove={onMove} onDragEnd={onEnd} onDragCancel={onCancel}>
      {children}
      <DragOverlay dropAnimation={null}>
        {label && (
          <div
            role="status"
            className="pointer-events-none rounded-md px-2 py-1 text-xs font-medium shadow-lg"
            style={{ background: label.valid ? "var(--studio-ok)" : "var(--studio-danger)", color: "#06120b" }}
          >
            {label.text}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

