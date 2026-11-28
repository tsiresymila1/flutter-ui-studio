import { flowToSteps, isLegacyFlow, type AnyFlow, type Step } from "./flow-model";
import { isFlow } from "./flows";
import { functionsOf } from "./functions";
import { SCREEN_EVENTS, SCREEN_EVENT_LABELS } from "./scaffold";
import { walkNodes } from "./tree";
import type { ProjectDocument, WidgetNode } from "./types";

/** Where a flow lives; the Flows tab groups by it. */
export type FlowGroup = { type: "screen"; screenId: string; name: string } | { type: "global" };

/** What to open when a row is clicked. */
export type FlowTarget =
  | { type: "widget"; screenId: string; nodeId: string; path: string }
  | { type: "screen"; screenId: string; part: string }
  | { type: "componentWidget"; componentId: string; nodeId: string; path: string }
  | { type: "function"; name: string };

export type FlowEntry = {
  /** Stable key: built from node/screen/function ids, never from list positions. */
  id: string;
  group: FlowGroup;
  kind: "widget" | "screenEvent" | "scaffold" | "component" | "function";
  /** `Button "Sign In" · onPressed`, `On load`, `login`. */
  title: string;
  /** `3 blocks`, `Function · 2 parameters`. */
  summary: string;
  target: FlowTarget;
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Number of blocks of a flow (graph nodes; steps for a legacy flow). */
export function flowBlockCount(flow: AnyFlow): number {
  return isLegacyFlow(flow) ? flow.steps.length : flow.nodes.length;
}

const blocksText = (flow: AnyFlow): string => {
  const n = flowBlockCount(flow);
  return `${n} block${n === 1 ? "" : "s"}`;
};

/** A readable name for a widget: its editor name, else its text/label/title prop, else just the type. */
function widgetLabel(node: WidgetNode): string {
  if (node.editor?.name) return `${node.type} "${node.editor.name}"`;
  const props = node.type === "Unsupported" ? {} : (node.props as Record<string, unknown>);
  for (const key of ["text", "label", "title", "hint"]) {
    const v = props[key];
    if (typeof v === "string" && v.trim() !== "") return `${node.type} "${v.length > 24 ? `${v.slice(0, 24)}…` : v}"`;
  }
  return node.type;
}

/** Flows found in an object, with the dotted path of each (`fab.onPressed`, `bottomNav.items.0.onTap`). */
function flowsWithPaths(value: unknown, path: string, out: { path: string; flow: AnyFlow }[]): void {
  if (isFlow(value)) out.push({ path, flow: value });
  else if (Array.isArray(value)) value.forEach((v, i) => flowsWithPaths(v, path ? `${path}.${i}` : String(i), out));
  else if (isRecord(value)) for (const [k, v] of Object.entries(value)) flowsWithPaths(v, path ? `${path}.${k}` : k, out);
}

function widgetFlows(node: WidgetNode): { path: string; flow: AnyFlow }[] {
  if (node.type === "Unsupported") return [];
  const found: { path: string; flow: AnyFlow }[] = [];
  for (const [key, value] of Object.entries(node.props as Record<string, unknown>)) {
    // Instance overrides of a component hold flows too, but belong to the component's own parameters.
    if (isFlow(value)) found.push({ path: key, flow: value });
  }
  return found;
}

/**
 * Every flow and function of the project, derived from the document: per screen the widget flows (button
 * `onPressed`, field `onChanged`…), the screen events and the flows of the screen chrome; then the global group
 * with component flows and the functions. Pure: the Flows tab keeps no copy of it.
 */
export function listFlows(doc: ProjectDocument): FlowEntry[] {
  const entries: FlowEntry[] = [];
  for (const screen of doc.screens) {
    const group: FlowGroup = { type: "screen", screenId: screen.id, name: screen.name };
    for (const part of SCREEN_EVENTS) {
      const flow = screen.scaffold?.[part];
      if (flow) entries.push({ id: `screen:${screen.id}:${part}`, group, kind: "screenEvent", title: SCREEN_EVENT_LABELS[part], summary: blocksText(flow), target: { type: "screen", screenId: screen.id, part } });
    }
    if (screen.root) {
      walkNodes(screen.root, (node) => {
        for (const { path, flow } of widgetFlows(node)) {
          entries.push({ id: `node:${node.id}:${path}`, group, kind: "widget", title: `${widgetLabel(node)} · ${path}`, summary: blocksText(flow), target: { type: "widget", screenId: screen.id, nodeId: node.id, path } });
        }
      });
    }
    const chrome: { path: string; flow: AnyFlow }[] = [];
    const { onLoad, onDispose, onResume, onPause, onRefresh, ...rest } = screen.scaffold ?? {};
    void [onLoad, onDispose, onResume, onPause, onRefresh];
    flowsWithPaths(rest, "", chrome);
    for (const { path, flow } of chrome) {
      entries.push({ id: `scaffold:${screen.id}:${path}`, group, kind: "scaffold", title: `Screen chrome · ${path}`, summary: blocksText(flow), target: { type: "screen", screenId: screen.id, part: path.split(".")[0] } });
    }
  }
  const global: FlowGroup = { type: "global" };
  for (const component of doc.components) {
    if (!component.root) continue;
    walkNodes(component.root as WidgetNode, (node) => {
      for (const { path, flow } of widgetFlows(node)) {
        entries.push({ id: `cnode:${node.id}:${path}`, group: global, kind: "component", title: `${component.name} › ${widgetLabel(node)} · ${path}`, summary: blocksText(flow), target: { type: "componentWidget", componentId: component.id, nodeId: node.id, path } });
      }
    });
  }
  for (const fn of functionsOf(doc)) {
    const n = fn.params?.length ?? 0;
    entries.push({ id: `fn:${fn.id}`, group: global, kind: "function", title: fn.name, summary: `Function · ${n} parameter${n === 1 ? "" : "s"}`, target: { type: "function", name: fn.name } });
  }
  return entries;
}

/** Where a flow block that calls an endpoint lives, so the UI can open it. */
export type FlowUsage = {
  /** The flow node id (an `endpoint` block). */
  nodeId: string;
  /** Owning screen, when the flow is on a widget or a screen event/chrome part. */
  screenId: string | null;
  /** Flow property path (`onPressed`, `scaffold.onLoad`, …) used to open the editor. */
  path: string;
  /** Human label of the owning widget or part. */
  label: string;
};

/** Every endpoint block that calls `connectionId` (and, when given, `endpointId`). */
export function endpointUsages(doc: ProjectDocument, connectionId: string, endpointId?: string): FlowUsage[] {
  const out: FlowUsage[] = [];
  const scanFlow = (flow: AnyFlow, owner: { screenId: string | null; path: string; label: string }) => {
    const steps = flowToSteps(flow);
    const visit = (step: Step) => {
      if (step.type === "endpoint" && step.connectionId === connectionId && (endpointId === undefined || step.endpointId === endpointId)) {
        out.push({ nodeId: "", screenId: owner.screenId, path: owner.path, label: owner.label });
      }
    };
    steps.forEach(visit);
  };
  // Graph flows expose node ids; legacy step flows do not, so they get an empty node id and still open the editor.
  const scanGraph = (flow: AnyFlow, owner: { screenId: string | null; path: string; label: string }) => {
    if (!isLegacyFlow(flow)) {
      for (const node of flow.nodes) {
        if (node.body.type === "endpoint" && node.body.connectionId === connectionId && (endpointId === undefined || node.body.endpointId === endpointId)) {
          out.push({ nodeId: node.id, screenId: owner.screenId, path: owner.path, label: owner.label });
        }
      }
      return;
    }
    scanFlow(flow, owner);
  };
  for (const screen of doc.screens) {
    if (screen.root) {
      walkNodes(screen.root, (node) => {
        for (const { path, flow } of widgetFlows(node)) scanGraph(flow, { screenId: screen.id, path, label: widgetLabel(node) });
      });
    }
    const chrome: { path: string; flow: AnyFlow }[] = [];
    flowsWithPaths(screen.scaffold ?? {}, "", chrome);
    for (const { path, flow } of chrome) scanGraph(flow, { screenId: screen.id, path, label: `Screen ${screen.name} · ${path}` });
  }
  for (const component of doc.components) {
    if (!component.root) continue;
    walkNodes(component.root as WidgetNode, (node) => {
      for (const { path, flow } of widgetFlows(node)) scanGraph(flow, { screenId: null, path, label: `${component.name} · ${widgetLabel(node)}` });
    });
  }
  // Dedupe: a legacy flow is visited once by scanFlow after scanGraph already found its nodes.
  return out.filter((u, i) => out.findIndex((x) => x.nodeId === u.nodeId && x.path === u.path && x.screenId === u.screenId) === i);
}

export type FlowFilter = { scope: "all" | "global" | { screenId: string }; query: string };

/** Applies the Flows tab filter: a scope (all / global / one screen) and a case-insensitive text search over title, summary and screen name. */
export function filterFlows(entries: readonly FlowEntry[], filter: FlowFilter): FlowEntry[] {
  const q = filter.query.trim().toLowerCase();
  return entries.filter((e) => {
    if (filter.scope === "global" && e.group.type !== "global") return false;
    if (typeof filter.scope === "object" && !(e.group.type === "screen" && e.group.screenId === filter.scope.screenId)) return false;
    if (q === "") return true;
    const screen = e.group.type === "screen" ? e.group.name : "global";
    return `${e.title} ${e.summary} ${screen}`.toLowerCase().includes(q);
  });
}
