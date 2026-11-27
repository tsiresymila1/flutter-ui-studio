"use client";

import { createContext, useState, type ReactNode } from "react";
import { getConditionOf, getScreen, conditionTargetLabel, type ConditionalPart, type PartList, type ScaffoldConditionTarget } from "@/core/document";
import { setScaffoldVisibility } from "@/core/commands";
import { runInline } from "@/features/editor/actions";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { ConditionButton, ConditionPanel, NO_VARIABLES, useConditionScope } from "./condition-panel";
import { FieldError } from "./controls";

/** Which scaffold part the list controls below belong to: their items get a condition button. */
export const ItemConditionScope = createContext<{ screenId: string; part: ConditionalPart } | null>(null);

type Parts = { button: ReactNode; body: ReactNode };

/**
 * The condition of one piece of the screen chrome (a whole part, its title / back button / header, or one list item).
 * Renders through `children` so the caller puts the compact button in its own header row and the editor below it.
 */
export function ScaffoldCondition({ screenId, target, children }: { screenId: string; target: ScaffoldConditionTarget; children: (parts: Parts) => ReactNode }) {
  const scaffold = useEditorStore((s) => getScreen(selectDoc(s), screenId)?.scaffold);
  const { usable } = useConditionScope();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const visibility = getConditionOf(scaffold, target);
  const label = conditionTargetLabel(target);
  const lower = label.toLowerCase();
  const button = <ConditionButton label={`Conditions for ${lower}`} active={visibility !== undefined} open={open} onToggle={() => setOpen((o) => !o)} />;
  const body = open ? (
    <div role="group" aria-label={`${label} visibility`} className="grid gap-1.5 rounded border border-[var(--studio-border)] bg-[var(--studio-panel-2)] p-1.5">
      <ConditionPanel
        value={visibility}
        elseModes={["remove"]}
        subject={lower}
        onChange={(next) => setError(runInline((d) => setScaffoldVisibility(d, screenId, target, next && { when: next.when, else: "remove" })))}
      />
      {usable.length === 0 && !visibility && <p className="text-[11px] text-[var(--studio-muted)]">{NO_VARIABLES}</p>}
      <FieldError id={`scaffold-visibility-${JSON.stringify(target)}-err`} message={error} />
    </div>
  ) : null;
  return <>{children({ button, body })}</>;
}

/** One item of a list in a part's form (action, tab, drawer item, bottom navigation item): the condition button and editor around it. */
export function ScaffoldItemCondition({ scope, listKey, index, children }: { scope: { screenId: string; part: ConditionalPart }; listKey: string; index: number; children: (parts: Parts) => ReactNode }) {
  return (
    <ScaffoldCondition screenId={scope.screenId} target={{ part: scope.part, list: listKey as PartList, index }}>
      {children}
    </ScaffoldCondition>
  );
}
