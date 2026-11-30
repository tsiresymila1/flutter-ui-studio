import { getPathValue, setPathValue } from "./components";
import { getWidgetDefinition } from "./registry";
import type { WidgetType } from "./props";
import type { ProjectDocument, WidgetNode } from "./types";

/**
 * Responsive layouts. A widget's own props are the mobile values; `responsive` adds per-breakpoint overrides
 * and per-breakpoint visibility (hidden on the listed breakpoints, visible elsewhere).
 * Breakpoints follow the common tablet/desktop split: < 768 mobile, 768-1023 tablet, >= 1024 desktop.
 */

export const BREAKPOINTS = [
  { id: "mobile", label: "Mobile", minWidth: 0 },
  { id: "tablet", label: "Tablet", minWidth: 768 },
  { id: "desktop", label: "Desktop", minWidth: 1024 },
] as const;

export type Breakpoint = (typeof BREAKPOINTS)[number]["id"];
export type ResponsiveProps = Readonly<Record<string, unknown>>;

export type ResponsiveConfig = {
  /** The widget is hidden on these breakpoints and visible on the others. */
  hiddenOn?: Breakpoint[];
  /** Prop overrides shown on tablets; the widget's own props are the mobile values. */
  tablet?: ResponsiveProps;
  /** Prop overrides shown on desktops; the widget's own props are the mobile values. */
  desktop?: ResponsiveProps;
};

export const breakpointForWidth = (width: number): Breakpoint =>
  width >= BREAKPOINTS[2].minWidth ? "desktop" : width >= BREAKPOINTS[1].minWidth ? "tablet" : "mobile";

export const breakpointLabel = (bp: Breakpoint): string => BREAKPOINTS.find((b) => b.id === bp)?.label ?? bp;

const overridesOf = (node: WidgetNode, bp: Breakpoint): ResponsiveProps | undefined => {
  if (node.type === "Unsupported" || !node.responsive) return undefined;
  return bp === "tablet" ? node.responsive.tablet : bp === "desktop" ? node.responsive.desktop : undefined;
};

/** Whether the widget is hidden on `bp` (responsive visibility is "remove", never "keep the space"). */
export const responsiveHidden = (node: WidgetNode, bp: Breakpoint): boolean =>
  node.type !== "Unsupported" && Boolean(node.responsive?.hiddenOn?.includes(bp));

/** The widget as it should render on `bp`: mobile keeps its own props, tablet/desktop apply their overrides. */
export function applyResponsive(node: WidgetNode, bp: Breakpoint): WidgetNode {
  const overrides = overridesOf(node, bp);
  if (!overrides) return node;
  let props: Record<string, unknown> = structuredClone({ ...(node as { props: Record<string, unknown> }).props });
  for (const [path, value] of Object.entries(overrides)) props = setPathValue(props, path, structuredClone(value));
  return { ...node, props } as WidgetNode;
}

/** The chain of widgets this responsive config applies to (`null` = none), for the canvas and the inspector. */
export function responsiveProblems(doc: ProjectDocument, node: WidgetNode): string[] {
  if (node.type === "Unsupported") return node.responsive ? ["Unsupported widgets cannot have responsive overrides"] : [];
  if (node.type === "SlotContent") return node.responsive ? ["Slot content is not a widget; put the responsive config on a widget inside it"] : [];
  const problems: string[] = [];
  const config = node.responsive;
  if (!config) return problems;
  const def = getWidgetDefinition(node.type as WidgetType);
  const paths = new Set(def.properties.map((p) => p.path));
  for (const bp of ["tablet", "desktop"] as const) {
    const overrides = config[bp];
    if (!overrides) continue;
    if (Object.keys(overrides).length === 0) problems.push(`The ${bp} overrides are empty`);
    for (const path of Object.keys(overrides) as string[]) {
      if (!paths.has(path)) problems.push(`"${path}" is not a property of ${def.displayName}`);
      else if (getPathValue({ ...(node as { props: Record<string, unknown> }).props }, path) === undefined && overrides[path] === undefined) {
        problems.push(`"${path}" has no value`);
      }
    }
  }
  for (const bp of config.hiddenOn ?? []) if (!BREAKPOINTS.some((b) => b.id === bp)) problems.push(`Unknown breakpoint "${String(bp)}"`);
  return problems;
}

/** Whether any node in the subtree (or its chrome) uses responsive config. */
export const subtreeUsesResponsive = (node: WidgetNode): boolean =>
  Boolean(node.responsive && (node.responsive.hiddenOn?.length || node.responsive.tablet || node.responsive.desktop)) || node.children.some(subtreeUsesResponsive);
