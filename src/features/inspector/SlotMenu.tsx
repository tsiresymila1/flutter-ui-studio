"use client";

import { PanelTop } from "lucide-react";
import { useState } from "react";
import { addComponentSlot, removeComponentSlot, setComponentSlot } from "@/core/commands";
import type { ComponentDefinition } from "@/core/document";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { runInline } from "@/features/editor/actions";

/** Marks the selected container of a component as its default or a named content slot (or removes that mark). */
export function SlotMenu({ component, nodeId }: { component: ComponentDefinition; nodeId: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const isDefault = component.slotNodeId === nodeId;
  const named = component.slots?.find((s) => s.nodeId === nodeId);
  const isSlot = isDefault || Boolean(named);

  const apply = (command: Parameters<typeof runInline>[0]) => {
    const err = runInline(command);
    setError(err);
    if (!err) {
      setOpen(false);
      setName("");
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="studio-btn studio-btn-border"
          aria-pressed={isSlot}
          aria-haspopup="dialog"
          title="Let instances of this component put their own widgets inside this one"
        >
          <PanelTop size={13} aria-hidden /> {isSlot ? "Slot ✓" : "Slot…"}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3" aria-label="Content slot">
        {isSlot ? (
          <div className="grid gap-2">
            <p className="text-xs text-[var(--studio-muted)]">{isDefault ? "This is the default content slot (instances drop widgets onto themselves)." : `This is the “${named?.key}” slot (instances fill it from a “${named?.key}” content block).`}</p>
            <button
              type="button"
              className="studio-btn studio-btn-border"
              onClick={() => apply((d) => (isDefault ? setComponentSlot(d, component.id, null) : removeComponentSlot(d, component.id, named?.key ?? "")))}
            >
              {isDefault ? "Remove default slot" : `Remove slot “${named?.key}”`}
            </button>
          </div>
        ) : (
          <div className="grid gap-2">
            <button type="button" className="studio-btn studio-btn-border justify-start" disabled={Boolean(component.slotNodeId)} onClick={() => apply((d) => setComponentSlot(d, component.id, nodeId))}>
              Use as default slot{component.slotNodeId ? " (already set)" : ""}
            </button>
            <div className="grid gap-1 border-t border-[var(--studio-border)] pt-2">
              <label htmlFor={`slot-name-${nodeId}`} className="text-[11px] text-[var(--studio-muted)]">
                Or a named slot (becomes a constructor parameter)
              </label>
              <div className="flex gap-1.5">
                <input
                  id={`slot-name-${nodeId}`}
                  className="studio-input"
                  placeholder="header"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && name.trim() !== "" && apply((d) => addComponentSlot(d, component.id, name, nodeId))}
                />
                <button type="button" className="studio-btn studio-btn-border" disabled={name.trim() === ""} onClick={() => apply((d) => addComponentSlot(d, component.id, name, nodeId))}>
                  Add
                </button>
              </div>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="mt-2 text-[11px] text-[var(--studio-danger)]">
            {error}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
