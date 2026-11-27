"use client";

import { useDraggable } from "@dnd-kit/core";
import {
  AlignCenterHorizontal,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Columns3,
  Component,
  Crosshair,
  ListTree,
  SlidersHorizontal,
  Image as ImageIcon,
  Eclipse,
  Frame,
  Grid3x3,
  Layers2,
  List,
  Minus,
  Ratio,
  ScrollText,
  SquareCheck,
  TextCursorInput,
  ToggleLeft,
  WrapText,
  Maximize2,
  Minimize2,
  Move,
  SeparatorHorizontal,
  MousePointerClick,
  Plus,
  Rows3,
  Search,
  Square,
  Star,
  Type,
  RectangleHorizontal,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { listLibraryDefinitions, type WidgetDefinition, type WidgetType } from "@/core/document";
import { addWidget } from "@/features/editor/actions";
import { EmptyState } from "@/shared/ui";

const ICONS: Record<string, LucideIcon> = {
  Type, Star, MousePointerClick, Square, Columns3, Rows3, Frame, RectangleHorizontal,
  Crosshair, ListTree, SlidersHorizontal, ImageIcon, AlignCenterHorizontal, Layers2, Move, Maximize2, Minimize2, SeparatorHorizontal,
  Minus, CircleDot, TextCursorInput, SquareCheck, ToggleLeft, Eclipse, Ratio, WrapText, List, ScrollText, Grid3x3, Component,
};

export type LibraryDragData = { kind: "library-widget"; widgetType: WidgetType };

const CATEGORY_LABEL = { basic: "Basic", layout: "Layout", scroll: "Scroll" } as const;

function LibraryItem({ def }: { def: WidgetDefinition }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `library:${def.type}`,
    data: { kind: "library-widget", widgetType: def.type } satisfies LibraryDragData,
  });
  const Icon = ICONS[def.icon] ?? Square;
  return (
    <li
      ref={setNodeRef}
      className="group relative flex min-w-0 items-center rounded-md border border-[var(--studio-border)] bg-[var(--studio-panel-2)] hover:border-[var(--studio-accent)]"
      style={{ opacity: isDragging ? 0.45 : 1, touchAction: "none" }}
    >
      <button
        type="button"
        className="flex h-8 min-w-0 flex-1 cursor-grab items-center gap-2 rounded-md px-2 text-left active:cursor-grabbing"
        aria-label={`Drag ${def.displayName} onto the canvas (keyboard: use the Add button)`}
        title={def.description}
        {...attributes}
        {...listeners}
      >
        <Icon size={15} className="shrink-0 text-[var(--studio-accent)]" aria-hidden />
        <span className="truncate text-xs">{def.displayName}</span>
      </button>
      <button
        type="button"
        className="studio-btn studio-icon-btn absolute right-0.5 top-1/2 h-6 w-6 -translate-y-1/2 bg-[var(--studio-panel-2)] opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
        aria-label={`Add ${def.displayName} to the selection`}
        title={`Add ${def.displayName} (into selected container, or after selected widget)`}
        onClick={() => addWidget(def.type)}
      >
        <Plus size={14} aria-hidden />
      </button>
    </li>
  );
}

export function WidgetLibrary() {
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const toggle = (category: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(category)) next.add(category);
      return next;
    });
  const searching = query.trim() !== "";
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const defs = listLibraryDefinitions().filter(
      (d) => !q || d.displayName.toLowerCase().includes(q) || d.description.toLowerCase().includes(q),
    );
    return (["basic", "layout", "scroll"] as const)
      .map((category) => ({ category, items: defs.filter((d) => d.category === category) }))
      .filter((g) => g.items.length > 0);
  }, [query]);

  return (
    <div className="flex h-full flex-col">
      <div className="p-2">
        <label className="relative block">
          <span className="sr-only">Search widgets</span>
          <Search size={13} className="pointer-events-none absolute left-2 top-2 text-[var(--studio-muted)]" aria-hidden />
          <input
            type="search"
            className="studio-input pl-7"
            placeholder="Search widgets"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {groups.length === 0 ? (
          <EmptyState icon={Search} title="No widgets match">
            Try a different name, e.g. “Row” or “Text”.
          </EmptyState>
        ) : (
          groups.map((g) => {
            // A search always shows its matches, whatever the group state.
            const open = searching || !collapsed.has(g.category);
            const Chevron = open ? ChevronDown : ChevronRight;
            return (
              <section key={g.category} className="mb-2" aria-label={CATEGORY_LABEL[g.category]}>
                <h3 className="mb-1">
                  <button
                    type="button"
                    className="studio-section-title flex w-full items-center gap-1 rounded px-1 py-1 text-left hover:bg-[var(--studio-panel-2)]"
                    aria-expanded={open}
                    onClick={() => toggle(g.category)}
                  >
                    <Chevron size={12} aria-hidden />
                    {CATEGORY_LABEL[g.category]}
                    <span className="ml-auto font-normal normal-case text-[var(--studio-muted)]">{g.items.length}</span>
                  </button>
                </h3>
                {open && (
                  <ul className="grid grid-cols-2 gap-1">
                    {g.items.map((def) => (
                      <LibraryItem key={def.type} def={def} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
