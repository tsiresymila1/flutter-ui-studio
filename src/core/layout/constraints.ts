import type { WidgetNode } from "@/core/document";

/**
 * Simplified Flutter BoxConstraints: whether the parent hands a node a *bounded* max extent per axis,
 * and whether the node is forced to fill it (`tight*`, e.g. a child of `Expanded`).
 */
export type Constraints = { boundedW: boolean; boundedH: boolean; tightW?: boolean; tightH?: boolean };
/** Whether the node expands to fill its (bounded) incoming extent. */
export type Fill = { w: boolean; h: boolean };

export const SCREEN_CONSTRAINTS: Constraints = { boundedW: true, boundedH: true };

const isPx = (v: unknown): v is number => typeof v === "number";

export const isFlexChild = (n: WidgetNode): boolean => n.type === "Expanded" || n.type === "Flexible" || n.type === "Spacer";

/** Constraints a parent passes to one of its children. */
export function childConstraints(parent: WidgetNode, child: WidgetNode, c: Constraints): Constraints {
  switch (parent.type) {
    case "Column":
      // Flex children share the bounded height; everything else is measured with an unbounded main axis.
      return { boundedW: c.boundedW, boundedH: isFlexChild(child) ? c.boundedH : false };
    case "Row":
      return { boundedW: isFlexChild(child) ? c.boundedW : false, boundedH: c.boundedH };
    case "Container":
    case "SizedBox":
      return { boundedW: isPx(parent.props.width) ? true : c.boundedW, boundedH: isPx(parent.props.height) ? true : c.boundedH };
    case "Expanded":
    case "Flexible": {
      // Main axis is unknown here (it belongs to the grandparent); the renderer sets tight via `withFlexTightness`.
      return { boundedW: c.boundedW, boundedH: c.boundedH, tightW: c.tightW, tightH: c.tightH };
    }
    case "Positioned": {
      const p = parent.props;
      return {
        boundedW: isPx(p.width) || (isPx(p.left) && isPx(p.right)),
        boundedH: isPx(p.height) || (isPx(p.top) && isPx(p.bottom)),
      };
    }
    case "Padding":
      return c; // padding deflates but keeps (tight) constraints
    case "Stack":
      return child.type === "Positioned" ? c : { boundedW: c.boundedW, boundedH: c.boundedH, tightW: parent.props.fit === "expand", tightH: parent.props.fit === "expand" };
    default:
      return { boundedW: c.boundedW, boundedH: c.boundedH };
  }
}

/** Applies the main-axis tightness that `Expanded`/tight `Flexible` impose on their child. */
export function withFlexTightness(flexNode: WidgetNode, axis: "row" | "column", c: Constraints): Constraints {
  const tight = flexNode.type === "Expanded" || (flexNode.type === "Flexible" && flexNode.props.fit === "tight");
  if (!tight) return c;
  return axis === "row" ? { ...c, tightW: true } : { ...c, tightH: true };
}

const cache = new WeakMap<WidgetNode, Map<number, Fill>>();

/** Whether `node` expands to the full bounded extent on each axis, given incoming constraints. Memoized per immutable node. */
export function measureFill(node: WidgetNode, c: Constraints): Fill {
  const key = (c.boundedW ? 1 : 0) | (c.boundedH ? 2 : 0) | (c.tightW ? 4 : 0) | (c.tightH ? 8 : 0);
  let perNode = cache.get(node);
  if (!perNode) {
    perNode = new Map();
    cache.set(node, perNode);
  }
  const hit = perNode.get(key);
  if (hit) return hit;
  const raw = computeFill(node, c);
  // Tight constraints force boxes (not intrinsic leaves) to fill that axis.
  const leaf = node.type === "Text" || node.type === "Icon" || node.type === "Button";
  const fill: Fill = leaf ? raw : { w: raw.w || Boolean(c.tightW), h: raw.h || Boolean(c.tightH) };
  perNode.set(key, fill);
  return fill;
}

function firstChildFill(node: WidgetNode, c: Constraints): Fill {
  const child = node.children[0];
  return child ? measureFill(child, childConstraints(node, child, c)) : { w: false, h: false };
}

function computeFill(node: WidgetNode, c: Constraints): Fill {
  switch (node.type) {
    case "Row": {
      const kids = node.children.map((k) => measureFill(k, childConstraints(node, k, c)));
      const hasFlex = node.children.some(isFlexChild);
      return {
        w: c.boundedW && (node.props.mainAxisSize === "max" || hasFlex),
        h: c.boundedH && (node.props.crossAxisAlignment === "stretch" || kids.some((k) => k.h)),
      };
    }
    case "Column": {
      const kids = node.children.map((k) => measureFill(k, childConstraints(node, k, c)));
      const hasFlex = node.children.some(isFlexChild);
      return {
        w: c.boundedW && (node.props.crossAxisAlignment === "stretch" || kids.some((k) => k.w)),
        h: c.boundedH && (node.props.mainAxisSize === "max" || hasFlex),
      };
    }
    case "Container": {
      const inner = firstChildFill(node, c);
      const hasChild = node.children.length > 0;
      const axis = (size: unknown, bounded: boolean, innerFill: boolean) => {
        if (isPx(size)) return false;
        if (size === "infinity") return bounded;
        if (!hasChild || node.props.alignment) return bounded;
        return innerFill;
      };
      return { w: axis(node.props.width, c.boundedW, inner.w), h: axis(node.props.height, c.boundedH, inner.h) };
    }
    case "SizedBox": {
      const inner = firstChildFill(node, c);
      const axis = (size: unknown, bounded: boolean, innerFill: boolean) => (isPx(size) ? false : size === "infinity" ? bounded : innerFill);
      return { w: axis(node.props.width, c.boundedW, inner.w), h: axis(node.props.height, c.boundedH, inner.h) };
    }
    case "Padding":
    case "Expanded":
    case "Flexible":
      return firstChildFill(node, c);
    case "Center":
    case "Align":
      return { w: c.boundedW, h: c.boundedH };
    case "Stack": {
      const flow = node.children.filter((k) => k.type !== "Positioned");
      const kids = flow.map((k) => measureFill(k, childConstraints(node, k, c)));
      const expand = node.props.fit === "expand" || flow.length === 0;
      return { w: c.boundedW && (expand || kids.some((k) => k.w)), h: c.boundedH && (expand || kids.some((k) => k.h)) };
    }
    default:
      return { w: false, h: false };
  }
}
