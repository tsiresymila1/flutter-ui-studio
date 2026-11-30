import { produce } from "immer";
import type { Breakpoint, ResponsiveConfig } from "@/core/document/responsive";
import { responsiveProblems } from "@/core/document";
import { locateNodeInProject } from "@/core/document/tree";
import { succeed, fail, type CommandResult } from "./result";
import type { ProjectDocument } from "@/core/document/types";

/** Edits the `responsive` config of a widget: undoable and validated. */
function editResponsive(doc: ProjectDocument, nodeId: string, label: string, edit: (config: ResponsiveConfig) => string | null): CommandResult {
  const loc = locateNodeInProject(doc, nodeId);
  if (!loc) return fail("not-found", `Widget ${nodeId} not found`);
  if (loc.node.type === "Unsupported") return fail("invalid-props", "Unsupported widgets cannot have a responsive config");
  if (loc.node.type === "SlotContent") return fail("invalid-props", "Slot content is not a widget; put the responsive config on a widget inside it");
  const next = produce(doc, (d) => {
    const node = locateNodeInProject(d as unknown as ProjectDocument, nodeId)?.node as { responsive?: ResponsiveConfig } | undefined;
    if (!node) return;
    const working: ResponsiveConfig = structuredClone(node.responsive ?? {});
    const error = edit(working);
    if (error) return;
    if (working.hiddenOn?.length || working.tablet || working.desktop) node.responsive = working;
    else node.responsive = undefined;
  });
  if (next === doc) return fail("invalid-props", label);
  // Locate again to validate with the produced document.
  const edited = locateNodeInProject(next, nodeId);
  const problems = edited ? responsiveProblems(next, edited.node) : [];
  if (problems.length > 0) return fail("invalid-props", problems[0]);
  return succeed(next, { label });
}

/** Hides or shows the widget on one breakpoint (`hiddenOn`). */
export function setResponsiveHidden(doc: ProjectDocument, nodeId: string, bp: Breakpoint, hidden: boolean): CommandResult {
  return editResponsive(doc, nodeId, `${hidden ? "Hide" : "Show"} on ${bp}`, (config) => {
    const list = new Set(config.hiddenOn ?? []);
    if (hidden) list.add(bp);
    else list.delete(bp);
    if (list.size === 0) delete config.hiddenOn;
    else config.hiddenOn = [...list];
    return null;
  });
}

/** Sets (or clears with `undefined`) one prop override of a breakpoint. */
export function setResponsiveOverride(doc: ProjectDocument, nodeId: string, bp: "tablet" | "desktop", path: string, value: unknown): CommandResult {
  return editResponsive(doc, nodeId, `Responsive ${bp}: ${path}`, (config) => {
    const bag: Record<string, unknown> = { ...(config[bp] ?? {}) };
    if (value === undefined) delete bag[path];
    else bag[path] = structuredClone(value);
    if (Object.keys(bag).length === 0) delete config[bp];
    else config[bp] = bag;
    if (!config.hiddenOn && !config.tablet && !config.desktop) return "no change";
    return null;
  });
}

/** Removes the whole responsive config of a widget. */
export function clearResponsive(doc: ProjectDocument, nodeId: string): CommandResult {
  return editResponsive(doc, nodeId, "Clear responsive layout", (config) => {
    delete config.hiddenOn;
    delete config.tablet;
    delete config.desktop;
    return null;
  });
}
