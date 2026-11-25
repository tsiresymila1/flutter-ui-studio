"use client";

import { Plus } from "lucide-react";
import { addSlotContent } from "@/core/commands";
import { defaultSlotChildren, slotContents, slotTarget, type ComponentDefinition, type WidgetNode } from "@/core/document";
import { runInline } from "@/features/editor/actions";
import { useEditorStore } from "@/features/editor/store";

/** What an instance puts into the slots of its component: the default slot and each named one. */
export function InstanceContent({ node, component }: { node: Extract<WidgetNode, { type: "ComponentInstance" }>; component: ComponentDefinition }) {
  const select = useEditorStore((s) => s.select);
  const own = defaultSlotChildren(node).length;
  const blocks = slotContents(node);
  return (
    <section aria-label="Content" className="border-b border-[var(--studio-border)] py-2">
      <h3 className="studio-section-title mb-1">Content</h3>
      {slotTarget(component) && (
        <p className="mb-1.5 text-xs leading-relaxed text-[var(--studio-muted)]">
          {own === 0
            ? `Default slot: empty. Drag widgets onto this instance (canvas or Layers) to put them inside ${component.name}.`
            : `Default slot: ${own} widget${own === 1 ? "" : "s"}. Edit them like any other widget.`}
        </p>
      )}
      {(component.slots ?? []).map((slot) => {
        const block = blocks.find((b) => b.props.slot === slot.key);
        const count = block?.children.length ?? 0;
        return (
          <div key={slot.key} className="flex items-center justify-between gap-2 py-0.5 text-xs">
            <span className="min-w-0 truncate">
              <b>{slot.key}</b> <span className="text-[var(--studio-muted)]">· {count === 0 ? "empty" : `${count} widget${count === 1 ? "" : "s"}`}</span>
            </span>
            {block ? (
              <button type="button" className="studio-btn studio-btn-border h-6" aria-label={`Open ${slot.key} content`} onClick={() => select(block.id)}>
                Open
              </button>
            ) : (
              <button type="button" className="studio-btn studio-btn-border h-6" aria-label={`Add ${slot.key} content`} onClick={() => void runInline((d) => addSlotContent(d, node.id, slot.key))}>
                <Plus size={12} aria-hidden /> Add
              </button>
            )}
          </div>
        );
      })}
      {(component.slots?.length ?? 0) > 0 && (
        <p className="mt-1 text-[11px] leading-snug text-[var(--studio-muted)]">Named slots are filled from a content block: add one, then drop widgets onto its row in Layers.</p>
      )}
    </section>
  );
}
