"use client";

import { Plus, Trash2 } from "lucide-react";
import { addSlotContent, deleteNode } from "@/core/commands";
import { builtinSlotBlock, builtinSlotsOf, type WidgetNode } from "@/core/document";
import { runInline } from "@/features/editor/actions";
import { useEditorStore } from "@/features/editor/store";
import { CollapsibleGroup } from "@/shared/ui";

/**
 * The widget slots of a TextField (prefix, suffix) or a ListTile (leading, trailing): put any widget there, e.g. an IconButton that
 * toggles a password's visibility. A slot replaces the matching icon property.
 */
export function BuiltinSlotsSection({ node }: { node: WidgetNode }) {
  const select = useEditorStore((s) => s.select);
  const slots = builtinSlotsOf(node.type);
  if (slots.length === 0) return null;
  return (
    <CollapsibleGroup title="Widget slots" storageKey="studio.inspector.slots">
      <p className="mb-1 text-[11px] leading-snug text-[var(--studio-muted)]">Use a widget instead of the icon (a button, a switch…). Drop one onto the slot row in Layers.</p>
      {slots.map((slot) => {
        const block = builtinSlotBlock(node, slot.key);
        const count = block?.children.length ?? 0;
        return (
          <div key={slot.key} className="flex items-center justify-between gap-2 py-0.5 text-xs">
            <span className="min-w-0 truncate">
              <b>{slot.label}</b> <span className="text-[var(--studio-muted)]">· {count === 0 ? (block ? "empty" : "icon") : "1 widget"}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              {block ? (
                <>
                  <button type="button" className="studio-btn studio-btn-border h-6" aria-label={`Open ${slot.key} slot`} onClick={() => select(block.id)}>
                    Open
                  </button>
                  <button type="button" className="studio-btn studio-icon-btn h-6 w-6" aria-label={`Remove ${slot.key} slot`} title="Back to the icon" onClick={() => void runInline((d) => deleteNode(d, block.id))}>
                    <Trash2 size={12} aria-hidden />
                  </button>
                </>
              ) : (
                <button type="button" className="studio-btn studio-btn-border h-6" aria-label={`Add ${slot.key} widget`} onClick={() => void runInline((d) => addSlotContent(d, node.id, slot.key))}>
                  <Plus size={12} aria-hidden /> Widget
                </button>
              )}
            </span>
          </div>
        );
      })}
    </CollapsibleGroup>
  );
}
