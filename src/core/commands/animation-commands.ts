import { produce } from "immer";
import type { EntrancePreset, PageTransition, WidgetAnimation } from "@/core/document/animation";
import { DEFAULT_ANIMATION } from "@/core/document/animation";
import { locateNodeInProject } from "@/core/document/tree";
import type { ProjectDocument } from "@/core/document/types";
import { fail, succeed, type CommandResult } from "./result";

/** Sets a widget's entrance animation (`null` clears it). */
export function setWidgetAnimation(doc: ProjectDocument, nodeId: string, animation: WidgetAnimation | null): CommandResult {
  if (!locateNodeInProject(doc, nodeId)) return fail("not-found", `Widget ${nodeId} not found`);
  const label = animation ? `Animate ${animation.preset}` : "Clear animation";
  const next = produce(doc, (d) => {
    const node = locateNodeInProject(d as unknown as ProjectDocument, nodeId)?.node as { animation?: WidgetAnimation } | undefined;
    if (node) node.animation = animation ? { ...animation } : undefined;
  });
  return succeed(next, { label });
}

/** Convenience: set only the preset (keeping a sensible duration). */
export function setEntrancePreset(doc: ProjectDocument, nodeId: string, preset: EntrancePreset): CommandResult {
  const node = locateNodeInProject(doc, nodeId)?.node;
  return setWidgetAnimation(doc, nodeId, preset === "none" ? null : { preset, durationMs: node?.animation?.durationMs ?? DEFAULT_ANIMATION.durationMs });
}

/** Sets the transition used when navigating to a screen. */
export function setPageTransition(doc: ProjectDocument, screenId: string, transition: PageTransition): CommandResult {
  if (!doc.screens.some((s) => s.id === screenId)) return fail("not-found", `Screen ${screenId} not found`);
  const next = produce(doc, (d) => {
    const screen = d.screens.find((s) => s.id === screenId);
    if (screen) screen.pageTransition = transition === "default" ? undefined : transition;
  });
  return succeed(next, { label: `Page transition ${transition}` });
}
