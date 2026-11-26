import type { WidgetNode } from "@/core/document";

/**
 * Simplified Flutter BoxConstraints: whether the parent hands a node a *bounded* max extent per axis,
 * and whether the node is forced to fill it (`tight*`, e.g. a child of `Expanded`).
 */
export type Constraints = { boundedW: boolean; boundedH: boolean; tightW?: boolean; tightH?: boolean };
/** Whether the node expands to fill its (bounded) incoming extent. */
export type Fill = { w: boolean; h: boolean };

export const SCREEN_CONSTRAINTS: Constraints = { boundedW: true, boundedH: true };
/** A component is previewed at a fixed width and as tall as its content, like a widget dropped into a scroll view. */
export const COMPONENT_CONSTRAINTS: Constraints = { boundedW: true, boundedH: false };

const isPx = (v: unknown): v is number => typeof v === "number";

export const isFlexChild = (n: WidgetNode): boolean => n.type === "Expanded" || n.type === "Flexible" || n.type === "Spacer";

/** Constraints a parent passes to one of its children. */
export function childConstraints(parent: WidgetNode, child: WidgetNode, c: Constraints): Constraints {
  switch (parent.type) {
    case "Column":
      // Flex children share the bounded height; everything else is measured with an unbounded main axis.
      // `stretch` hands every child a *tight* cross axis.
      return { boundedW: c.boundedW, boundedH: isFlexChild(child) ? c.boundedH : false, ...(parent.props.crossAxisAlignment === "stretch" && c.boundedW && { tightW: true }) };
    case "Row":
      return { boundedW: isFlexChild(child) ? c.boundedW : false, boundedH: c.boundedH, ...(parent.props.crossAxisAlignment === "stretch" && c.boundedH && { tightH: true }) };
    case "Container":
    case "SizedBox": {
      // A fixed (or infinite, when bounded) size is a *tight* constraint for the child: `SizedBox(width: 200, child: Button)`
      // stretches the button to 200. `Container(alignment: …)` wraps its child in `Align`, which loosens it again.
      const aligned = parent.type === "Container" && parent.props.alignment !== undefined;
      const tight = (size: unknown, bounded: boolean, incoming?: boolean) => !aligned && (isPx(size) || (size === "infinity" && bounded) || Boolean(incoming));
      return {
        boundedW: isPx(parent.props.width) ? true : c.boundedW,
        boundedH: isPx(parent.props.height) ? true : c.boundedH,
        tightW: tight(parent.props.width, c.boundedW, c.tightW),
        tightH: tight(parent.props.height, c.boundedH, c.tightH),
      };
    }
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
    case "Card":
    case "Opacity":
      return c; // these keep (tight) constraints; padding/margins only deflate them
    case "AspectRatio":
      // The child is tightened to the computed box on both axes.
      return { boundedW: true, boundedH: true, tightW: true, tightH: true };
    case "ListView": {
      // Items get an unbounded main axis and a tight cross axis (they span the list).
      const horizontal = parent.props.scrollDirection === "horizontal";
      return horizontal
        ? { boundedW: false, boundedH: c.boundedH, tightH: true }
        : { boundedW: c.boundedW, boundedH: false, tightW: true };
    }
    case "SingleChildScrollView":
      return parent.props.scrollDirection === "horizontal"
        ? { boundedW: false, boundedH: c.boundedH }
        : { boundedW: c.boundedW, boundedH: false };
    case "GridView":
      // Every cell is a tight box.
      return { boundedW: true, boundedH: true, tightW: true, tightH: true };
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

/**
 * Widgets with an intrinsic size that tight constraints do not visibly stretch (text, lists, sliders). `Icon`, `Checkbox` and
 * `Switch` are not here: under a tight width Flutter gives them the whole width and centers the glyph.
 * Buttons are not here: in Flutter `Expanded`/`SizedBox(width: …)` around a button makes it fill the box.
 */
const LEAF_TYPES: ReadonlySet<string> = new Set(["Text", "Divider", "TextField", "ListTile", "Slider", "RadioGroup"]);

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
  const leaf = LEAF_TYPES.has(node.type);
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
    case "Card":
    case "Opacity":
    case "Expanded":
    case "Flexible":
      return firstChildFill(node, c);
    case "Button": {
      const { minWidth, minHeight } = node.props;
      return { w: minWidth === "infinity" && c.boundedW, h: minHeight === "infinity" && c.boundedH };
    }
    case "Image":
      return { w: node.props.width === "infinity" && c.boundedW, h: node.props.height === "infinity" && c.boundedH };
    case "Divider":
    case "TextField":
    case "ListTile":
    case "Slider":
    case "RadioGroup":
      return { w: c.boundedW, h: false };
    case "AspectRatio":
      return { w: c.boundedW, h: !c.boundedW && c.boundedH };
    case "ListView":
    case "GridView": {
      const horizontal = node.props.scrollDirection === "horizontal";
      return horizontal
        ? { w: c.boundedW && !node.props.shrinkWrap, h: c.boundedH }
        : { w: c.boundedW, h: c.boundedH && !node.props.shrinkWrap };
    }
    case "SingleChildScrollView": {
      const inner = firstChildFill(node, c);
      return node.props.scrollDirection === "horizontal" ? { w: false, h: inner.h } : { w: inner.w, h: false };
    }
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
