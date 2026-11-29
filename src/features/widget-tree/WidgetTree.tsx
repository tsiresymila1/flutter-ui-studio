"use client";

import { ChevronDown, ChevronRight, Copy, Eye, EyeOff, GitBranch, Layers, Lock, LockOpen, MoveDown, MoveUp, Trash2 } from "lucide-react";
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { deleteNode, duplicateNode, moveNodeBy, updateNodeEditor, type Command } from "@/core/commands";
import { getNodePath, hasConditions, type WidgetNode } from "@/core/document";
import { selectDoc, useActiveRoot, useEditorStore } from "@/features/editor/store";
import { useSubjectDrag } from "@/features/widget-library/drag-source";
import { EmptyState } from "@/shared/ui";
import { describeNode, flattenVisible, navigateTree, nodeHint } from "./tree-utils";

export function WidgetTree() {
  const screen = useActiveRoot();
  const components = useEditorStore(selectDoc).components;
  const customWidgets = useEditorStore(selectDoc).customWidgets;
  const selectedId = useEditorStore((s) => s.selectedNodeId);
  const hoveredId = useEditorStore((s) => s.hoveredNodeId);
  const select = useEditorStore((s) => s.select);
  const hover = useEditorStore((s) => s.hover);
  const run = useEditorStore((s) => s.run);

  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const dropRow = useEditorStore((s) => s.dropFeedback)?.row ?? null;
  const dropValid = useEditorStore((s) => s.dropFeedback)?.valid ?? true;
  /* Rows drag as one region; the screen root, locked rows and the inline rename field never start a move. */
  const drag = useSubjectDrag("layer-node", (target) => {
    if (!(target instanceof Element) || target.closest("input")) return null;
    const row = target.closest("[data-layer-id]");
    const id = row?.getAttribute("data-layer-id");
    if (!id || row?.getAttribute("aria-level") === "1" || row?.getAttribute("data-locked") === "true") return null;
    return { kind: "node", nodeId: id };
  });

  /* Selecting on the canvas expands the path to that node so it is visible here (adjusted during render, not in an effect). */
  const [seenSelectedId, setSeenSelectedId] = useState<string | null>(selectedId);
  if (seenSelectedId !== selectedId) {
    setSeenSelectedId(selectedId);
    if (selectedId) {
      const path = getNodePath(screen.root, selectedId).slice(0, -1);
      if (path.some((id) => collapsed.has(id))) setCollapsed(new Set([...collapsed].filter((id) => !path.includes(id))));
    }
  }

  const rows = useMemo(() => flattenVisible(screen.root, collapsed), [screen.root, collapsed]);
  /* Large designs: only render the rows near the scroll position (the tree can hold thousands of nodes). */
  const [scrollTop, setScrollTop] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const ROW_HEIGHT = 28;
  const windowed = rows.length > 200;
  const start = windowed ? Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 10) : 0;
  const end = windowed ? Math.min(rows.length, start + 50) : rows.length;
  const view = rows.slice(start, end);
  const activeFocusId = focusId && rows.some((r) => r.node.id === focusId) ? focusId : (selectedId && rows.some((r) => r.node.id === selectedId) ? selectedId : rows[0]?.node.id ?? null);

  const focusRow = useCallback((id: string) => {
    setFocusId(id);
    const index = rows.findIndex((r) => r.node.id === id);
    if (windowed && index >= 0 && listRef.current) {
      listRef.current.scrollTop = Math.max(0, index * ROW_HEIGHT - ROW_HEIGHT * 4);
      setScrollTop(listRef.current.scrollTop);
    }
    requestAnimationFrame(() => rowRefs.current.get(id)?.focus());
  }, [rows, windowed]);

  const toggle = (id: string, expand: boolean) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (expand) next.delete(id);
      else next.add(id);
      return next;
    });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, id: string) => {
    if (renamingId) return;
    if (e.key === "F2") {
      e.preventDefault();
      setRenamingId(id);
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      run((doc) => deleteNode(doc, id));
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      select(id);
      return;
    }
    if (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      const res = navigateTree(rows, id, e.key);
      if (res.toggle) toggle(res.toggle.id, res.toggle.expand);
      if (res.focusId) {
        select(res.focusId);
        focusRow(res.focusId);
      }
    }
  };

  /* Rows are memoized; their handlers are stable wrappers that call the latest closures, so a hover or a
     selection change re-renders only the rows whose own state changed (not thousands of rows). */
  const latest: RowActions = {
    select: (id) => {
      select(id);
      setFocusId(id);
    },
    hover,
    toggle,
    startRename: (id) => setRenamingId(id),
    endRename: (id, restoreFocus) => {
      setRenamingId(null);
      if (restoreFocus) focusRow(id);
    },
    key: onKeyDown,
    run,
    register: (id, el) => {
      if (el) rowRefs.current.set(id, el);
      else rowRefs.current.delete(id);
    },
  };
  const latestRef = useRef(latest);
  useLayoutEffect(() => {
    latestRef.current = latest;
  });
  const actions = useMemo<RowActions>(
    () => ({
      select: (id) => latestRef.current.select(id),
      hover: (id) => latestRef.current.hover(id),
      toggle: (id, expand) => latestRef.current.toggle(id, expand),
      startRename: (id) => latestRef.current.startRename(id),
      endRename: (id, restoreFocus) => latestRef.current.endRename(id, restoreFocus),
      key: (e, id) => latestRef.current.key(e, id),
      run: (command) => latestRef.current.run(command),
      register: (id, el) => latestRef.current.register(id, el),
    }),
    [],
  );

  if (rows.length === 0) return <EmptyState icon={Layers} title="No layers" />;

  return (
    <div {...drag} ref={listRef} onScroll={(e) => windowed && setScrollTop(e.currentTarget.scrollTop)} role="tree" aria-label={`Layers of ${screen.name}`} className="h-full overflow-y-auto py-1" style={{ touchAction: "none" }}>
      {start > 0 && <div aria-hidden style={{ height: start * ROW_HEIGHT }} />}
      {view.map(({ node, depth, hasChildren, expanded }) => (
        <LayerRow
          key={node.id}
          node={node}
          depth={depth}
          hasChildren={hasChildren}
          expanded={expanded}
          name={describeNode(node, components, customWidgets)}
          slotLabel={node.id === screen.slotNodeId ? "slot" : (screen.slots?.find((s) => s.nodeId === node.id)?.key ?? null)}
          selected={node.id === selectedId}
          hovered={node.id === hoveredId}
          tabbable={node.id === activeFocusId}
          renaming={renamingId === node.id}
          dropPlacement={dropRow?.targetId === node.id ? dropRow.placement : null}
          dropValid={dropValid}
          actions={actions}
        />
      ))}
      {windowed && end < rows.length && <div aria-hidden style={{ height: (rows.length - end) * ROW_HEIGHT }} />}
    </div>
  );
}

type RowActions = {
  select: (id: string) => void;
  hover: (id: string | null) => void;
  toggle: (id: string, expand: boolean) => void;
  startRename: (id: string) => void;
  endRename: (id: string, restoreFocus: boolean) => void;
  key: (e: KeyboardEvent<HTMLDivElement>, id: string) => void;
  run: (command: Command) => unknown;
  register: (id: string, el: HTMLDivElement | null) => void;
};

type LayerRowProps = {
  node: WidgetNode;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  name: string;
  /** `slot` for the default slot, the slot name for a named one. */
  slotLabel: string | null;
  selected: boolean;
  hovered: boolean;
  tabbable: boolean;
  renaming: boolean;
  dropPlacement: "before" | "inside" | "after" | null;
  dropValid: boolean;
  actions: RowActions;
};

/** Tooltip of the conditional icon: what depends on a condition. */
function conditionalHint(node: WidgetNode): string {
  const parts = [node.visibleWhen ? (node.visibleWhen.else === "remove" ? "shown only while a condition holds" : "hidden (keeps its space) while a condition fails") : null, node.propRules ? `conditional values: ${Object.keys(node.propRules).join(", ")}` : null];
  return parts.filter(Boolean).join("; ");
}

const LayerRow = memo(function LayerRow({ node, depth, hasChildren, expanded, name, slotLabel, selected, hovered, tabbable, renaming, dropPlacement, dropValid, actions }: LayerRowProps) {
  const isRoot = depth === 0;
  const hint = nodeHint(node);
  const { run } = actions;
  return (
    <div
      ref={(el) => actions.register(node.id, el)}
      role="treeitem"
      aria-level={depth + 1}
      aria-selected={selected}
      aria-expanded={hasChildren ? expanded : undefined}
      aria-label={`${name}${node.editor?.hidden ? ", hidden" : ""}${node.editor?.locked ? ", locked" : ""}${hasConditions(node) ? ", conditional" : ""}`}
      tabIndex={tabbable ? 0 : -1}
      data-testid={`layer-${node.id}`}
      data-layer-id={node.id}
      data-locked={node.editor?.locked ? "true" : undefined}
      className="group relative flex h-7 cursor-default items-center gap-1 pr-1 text-xs outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--studio-accent)]"
      style={{
        paddingLeft: 6 + depth * 14,
        background:
          dropPlacement === "inside"
            ? `color-mix(in srgb, ${dropValid ? "var(--studio-ok)" : "var(--studio-danger)"} 22%, transparent)`
            : selected
              ? "var(--studio-accent-soft)"
              : hovered
                ? "var(--studio-panel-2)"
                : undefined,
        opacity: node.editor?.hidden ? 0.5 : 1,
        // Insertion marker for "before"/"after" drops.
        boxShadow: dropPlacement && dropPlacement !== "inside" ? `inset 0 ${dropPlacement === "before" ? "2px" : "-2px"} 0 var(--studio-ok)` : undefined,
      }}
      onClick={() => actions.select(node.id)}
      onDoubleClick={() => actions.startRename(node.id)}
      onMouseEnter={() => actions.hover(node.id)}
      onMouseLeave={() => actions.hover(null)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget) actions.key(e, node.id);
      }}
    >
      <button
        type="button"
        tabIndex={-1}
        className="grid h-5 w-5 shrink-0 place-items-center rounded text-[var(--studio-muted)] hover:bg-[var(--studio-panel-2)]"
        aria-label={hasChildren ? (expanded ? `Collapse ${name}` : `Expand ${name}`) : undefined}
        aria-hidden={!hasChildren}
        onClick={(e) => {
          e.stopPropagation();
          if (hasChildren) actions.toggle(node.id, !expanded);
        }}
      >
        {hasChildren ? expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} /> : null}
      </button>

      {renaming ? (
        <input
          autoFocus
          className="studio-input h-5 flex-1 px-1"
          defaultValue={node.editor?.name ?? ""}
          placeholder={node.type === "Unsupported" ? node.originalType : node.type}
          aria-label={`Rename ${name}`}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => {
            run((doc) => updateNodeEditor(doc, node.id, { name: e.target.value }));
            actions.endRename(node.id, true);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") actions.endRename(node.id, true);
          }}
        />
      ) : (
        <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <span className="truncate font-medium">{name}</span>
          {slotLabel && <span className="shrink-0 rounded bg-[var(--studio-accent-soft)] px-1 text-[10px] text-[var(--studio-accent)]">{slotLabel === "slot" ? "slot" : `slot: ${slotLabel}`}</span>}
          {hint && <span className="truncate text-[var(--studio-muted)]">{hint}</span>}
          {hasConditions(node) && (
            <span className="shrink-0 text-[var(--studio-accent)]" role="img" aria-label="Conditional" title={conditionalHint(node)} data-testid={`conditional-${node.id}`}>
              <GitBranch size={11} aria-hidden />
            </span>
          )}
        </span>
      )}

      <span className="flex shrink-0 items-center opacity-0 focus-within:opacity-100 group-hover:opacity-100" style={selected ? { opacity: 1 } : undefined}>
        {selected && !isRoot && (
          <>
            <RowButton label={`Move ${name} up`} icon={MoveUp} onClick={() => run((d) => moveNodeBy(d, node.id, -1))} />
            <RowButton label={`Move ${name} down`} icon={MoveDown} onClick={() => run((d) => moveNodeBy(d, node.id, 1))} />
            <RowButton label={`Duplicate ${name}`} icon={Copy} onClick={() => run((d) => duplicateNode(d, node.id))} />
            <RowButton label={`Delete ${name}`} icon={Trash2} onClick={() => run((d) => deleteNode(d, node.id))} />
          </>
        )}
        <RowButton
          label={node.editor?.locked ? `Unlock ${name}` : `Lock ${name}`}
          icon={node.editor?.locked ? Lock : LockOpen}
          onClick={() => run((d) => updateNodeEditor(d, node.id, { locked: !node.editor?.locked }))}
          active={node.editor?.locked}
        />
        <RowButton
          label={node.editor?.hidden ? `Show ${name}` : `Hide ${name}`}
          icon={node.editor?.hidden ? EyeOff : Eye}
          onClick={() => run((d) => updateNodeEditor(d, node.id, { hidden: !node.editor?.hidden }))}
          active={node.editor?.hidden}
        />
      </span>
    </div>
  );
});

function RowButton({
  label,
  icon: Icon,
  onClick,
  active,
}: {
  label: string;
  icon: typeof Eye;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      className="grid h-5 w-5 place-items-center rounded hover:bg-[var(--studio-panel-2)]"
      style={{ color: active ? "var(--studio-accent)" : "var(--studio-muted)" }}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <Icon size={12} aria-hidden />
    </button>
  );
}
