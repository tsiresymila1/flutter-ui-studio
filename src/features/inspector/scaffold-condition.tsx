"use client";

import { createContext, useState, type ReactNode } from "react";
import { getConditionOf, getScreen, conditionTargetLabel, type ConditionalPart, type PartList, type ScaffoldConditionTarget } from "@/core/document";
import { setScaffoldVisibility } from "@/core/commands";
import { runInline } from "@/features/editor/actions";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { ConditionPanel } from "./condition-panel";
import { FieldError } from "./controls";

/** Which scaffold part the list controls below belong to: their items get a Visible row. */
export const ItemConditionScope = createContext<{ screenId: string; part: ConditionalPart } | null>(null);

type Parts = { /** The "Visible" row of the piece: Always, or When… with its condition. */ row: ReactNode; /** Whether the piece has a condition. */ active: boolean };

/**
 * The visibility of one piece of the screen chrome (a whole part, its title / back button / header, or one list item) as an explicit
 * "Visible" row. Renders through `children` so the caller puts the row where the piece's own fields are.
 */
export function ScaffoldCondition({ screenId, target, children }: { screenId: string; target: ScaffoldConditionTarget; children: (parts: Parts) => ReactNode }) {
  const scaffold = useEditorStore((s) => getScreen(selectDoc(s), screenId)?.scaffold);
  const [error, setError] = useState<string | null>(null);
  const visibility = getConditionOf(scaffold, target);
  const lower = conditionTargetLabel(target).toLowerCase();
  const row = (
    <div className="grid gap-1" role="group" aria-label={`${conditionTargetLabel(target)} visibility`}>
      <ConditionPanel value={visibility} elseModes={["remove"]} subject={lower} onChange={(next) => setError(runInline((d) => setScaffoldVisibility(d, screenId, target, next && { when: next.when, else: "remove" })))} />
      <FieldError id={`scaffold-visibility-${JSON.stringify(target)}-err`} message={error} />
    </div>
  );
  return <>{children({ row, active: visibility !== undefined })}</>;
}

/** One item of a list in a part's form (action, tab, drawer item, bottom navigation item): the Visible row around it. */
export function ScaffoldItemCondition({ scope, listKey, index, children }: { scope: { screenId: string; part: ConditionalPart }; listKey: string; index: number; children: (parts: Parts) => ReactNode }) {
  return (
    <ScaffoldCondition screenId={scope.screenId} target={{ part: scope.part, list: listKey as PartList, index }}>
      {children}
    </ScaffoldCondition>
  );
}
