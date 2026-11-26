import { produce } from "immer";
import {
  createWidgetNode,
  getComponent,
  locateNodeInProject,
  placementErrorInProject,
  getWidgetDefinition,
  type ProjectDocument,
  type WidgetNode,
  type WidgetType,
} from "@/core/document";
import { fail, succeed, type CommandResult } from "./result";

/** What a screen's root can be. The first screen widget is no longer always a `Column`. */
export const SCREEN_BODIES = ["column", "listView", "scroll", "stack", "center"] as const;
export type ScreenBody = (typeof SCREEN_BODIES)[number];

/** Widgets a node can be wrapped in (all take a single child). */
export const WRAPPERS = ["Padding", "Center", "Container", "SizedBox", "Card", "Expanded", "SingleChildScrollView"] as const satisfies readonly WidgetType[];
export type Wrapper = (typeof WRAPPERS)[number];

const typeOf = (n: WidgetNode): string => (n.type === "Unsupported" ? n.originalType : n.type);
const make = (type: WidgetType, children: WidgetNode[] = []): WidgetNode => ({ ...createWidgetNode(type), children }) as WidgetNode;

/** Which `ScreenBody` a root is, or `null` for any other widget (the screen then shows "Custom"). */
export function bodyKindOf(root: WidgetNode): ScreenBody | null {
  switch (root.type) {
    case "Column":
      return "column";
    case "ListView":
      return "listView";
    case "Stack":
      return "stack";
    case "Center":
      return "center";
    case "SingleChildScrollView":
      return root.children.length === 1 && root.children[0].type === "Column" ? "scroll" : null;
    default:
      return null;
  }
}

/** The widgets a root shows: a scroll view's content is the Column inside it. */
function contentOf(root: WidgetNode): WidgetNode[] {
  return root.type === "SingleChildScrollView" && root.children.length === 1 && root.children[0].type === "Column" ? root.children[0].children : root.children;
}

/** Fresh root of `kind` around `items`; it keeps the old root's id (selection and history stay valid) and editor flags. */
function buildBody(kind: ScreenBody, items: WidgetNode[], old: WidgetNode): WidgetNode {
  const column = (kids: WidgetNode[], stretch: boolean): WidgetNode => {
    const c = make("Column", kids);
    if (stretch) (c as { props: Record<string, unknown> }).props.crossAxisAlignment = "stretch";
    else (c as { props: Record<string, unknown> }).props.mainAxisSize = "min";
    return c;
  };
  let root: WidgetNode;
  switch (kind) {
    case "column":
      root = column(items, true);
      break;
    case "listView":
      root = make("ListView", items);
      break;
    case "stack":
      root = make("Stack", items);
      break;
    case "center":
      root = make("Center", items.length <= 1 ? items : [column(items, false)]);
      break;
    case "scroll":
      root = make("SingleChildScrollView", [column(items, true)]);
      (root.children[0] as { props: Record<string, unknown> }).props.mainAxisSize = "min";
      break;
  }
  return { ...root, id: old.id, ...(old.editor ? { editor: old.editor } : {}) } as WidgetNode;
}

/** Placement problem of putting `items` into `parent` (a widget with no children yet), or `null`. */
function itemsError(doc: ProjectDocument, parent: WidgetNode, items: WidgetNode[]): string | null {
  for (let i = 0; i < items.length; i += 1) {
    const problem = placementErrorInProject(doc, { ...parent, children: items.slice(0, i) } as WidgetNode, typeOf(items[i]), i);
    if (problem) return problem;
  }
  return null;
}

/**
 * Changes what a screen's root widget is (Column, ListView, scroll view, Stack, Center) and keeps its content.
 * Fails, leaving the document untouched, when a child cannot live in the new root (e.g. `Expanded` in a `Stack`).
 */
export function setScreenBody(doc: ProjectDocument, screenId: string, kind: ScreenBody): CommandResult {
  const screen = doc.screens.find((s) => s.id === screenId);
  if (!screen) return fail("not-found", `Screen ${screenId} not found`);
  if (!SCREEN_BODIES.includes(kind)) return fail("invalid-props", "Unknown screen body");
  if (bodyKindOf(screen.root) === kind) return fail("invalid-props", "The screen already has that body");
  const items = contentOf(screen.root);
  const body = buildBody(kind, structuredClone(items), screen.root);
  // The widget that directly holds the items: the root, or the Column inside a scroll view / a Center with several children.
  const holder = kind === "scroll" || (kind === "center" && items.length > 1) ? body.children[0] : body;
  const problem = itemsError(doc, holder, holder.children);
  if (problem) return fail("invalid-placement", problem);
  const next = produce(doc, (d) => {
    const s = d.screens.find((x) => x.id === screenId);
    if (s) s.root = body;
  });
  return succeed(next, { label: "Change screen body", selectNodeId: body.id });
}

/** Wraps a widget (any, including a root) in `Padding`, `Center`, `Container`, `SizedBox`, `Card`, `Expanded` or a scroll view. */
export function wrapNode(doc: ProjectDocument, nodeId: string, wrapper: Wrapper): CommandResult {
  const loc = locateNodeInProject(doc, nodeId);
  if (!loc) return fail("not-found", `Node ${nodeId} not found`);
  if (!WRAPPERS.includes(wrapper)) return fail("invalid-props", "Cannot wrap in that widget");
  const holder = make(wrapper, []);
  if (loc.parent) {
    const here = placementErrorInProject(doc, { ...loc.parent, children: loc.parent.children.filter((c) => c.id !== nodeId) } as WidgetNode, wrapper, loc.index);
    if (here) return fail("invalid-placement", here);
  } else if (getWidgetDefinition(wrapper).allowedParents) {
    return fail("invalid-placement", `${wrapper} must be placed inside ${getWidgetDefinition(wrapper).allowedParents?.join(" or ")}, so it cannot be a screen root`);
  }
  const inside = placementErrorInProject(doc, holder, typeOf(loc.node), 0);
  if (inside) return fail("invalid-placement", inside);
  const wrapped: WidgetNode = { ...holder, children: [loc.node] } as WidgetNode;
  const next = produce(doc, (d) => {
    const at = locateNodeInProject(d, nodeId);
    if (!at) return;
    const w = { ...wrapped, children: [at.node] } as WidgetNode;
    if (at.parent) at.parent.children[at.index] = w;
    else if (at.owner.kind === "screen") {
      const s = d.screens.find((x) => x.id === at.owner.id);
      if (s) s.root = w;
    } else {
      const c = getComponent(d, at.owner.id);
      if (c) c.root = w;
    }
  });
  return succeed(next, { label: `Wrap in ${wrapper}`, selectNodeId: holder.id });
}
