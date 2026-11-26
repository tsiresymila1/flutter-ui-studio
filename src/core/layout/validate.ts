import type { Diagnostic } from "@/core/diagnostics";
import { expandInstances, safeInsets, scaffoldInsets, selectableNodeId, type ProjectDocument, type ScreenDocument, type WidgetNode } from "@/core/document";
import { SCREEN_CONSTRAINTS, childConstraints, isFlexChild, type Constraints } from "./constraints";

const isPx = (v: unknown): v is number => typeof v === "number";

/** Fixed pixel extent along an axis when it is known without measuring text, else `null`. */
function knownExtent(node: WidgetNode, axis: "w" | "h"): number | null {
  switch (node.type) {
    case "Container":
    case "SizedBox": {
      const v = axis === "w" ? node.props.width : node.props.height;
      if (!isPx(v)) return null;
      return v + (node.type === "Container" ? marginOf(node, axis) : 0);
    }
    case "Icon":
      return node.props.size ?? 24;
    case "Positioned":
      return null;
    default:
      return null;
  }
}

function marginOf(node: Extract<WidgetNode, { type: "Container" }>, axis: "w" | "h"): number {
  const m = node.props.margin;
  if (!m) return 0;
  return axis === "w" ? m.left + m.right : m.top + m.bottom;
}

type Size = { w: number | null; h: number | null };

/**
 * Layout-quality diagnostics for documents that are structurally valid but would misbehave in Flutter.
 * Mirrors the same constraint model the preview uses, so canvas and diagnostics agree.
 */
export function validateLayout(doc: ProjectDocument): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const screen of doc.screens) validateScreen(doc, screen, out);
  return out;
}

function validateScreen(doc: ProjectDocument, screen: ScreenDocument, out: Diagnostic[]): void {
  // Diagnostics inside a component instance are reported on the instance (the node the user can select).
  const push = (severity: Diagnostic["severity"], code: string, message: string, nodeId: string) => {
    const id = selectableNodeId(nodeId);
    if (!out.some((d) => d.code === code && d.nodeId === id && d.screenId === screen.id)) {
      out.push({ severity, code, message, nodeId: id, screenId: screen.id });
    }
  };

  const visit = (node: WidgetNode, parent: WidgetNode | null, c: Constraints, avail: Size) => {
    if (node.type === "Unsupported") {
      node.children.forEach((k) => visit(k, node, c, { w: null, h: null }));
      return;
    }

    if (isFlexChild(node) && parent && (parent.type === "Row" || parent.type === "Column")) {
      const mainBounded = parent.type === "Column" ? c.boundedH : c.boundedW;
      if (!mainBounded) {
        const dim = parent.type === "Column" ? "height" : "width";
        push(
          "error",
          "layout/unbounded-flex",
          `${node.type} needs a bounded ${dim}, but its ${parent.type} has an unbounded ${dim} (it sits inside another ${parent.type === "Column" ? "Column" : "Row"} or a scroll view). Flutter throws at runtime. Wrap that ${parent.type} in Expanded, or give it a fixed ${dim}.`,
          node.id,
        );
      }
    }

    if ((node.type === "ListView" || node.type === "GridView") && !node.props.shrinkWrap) {
      const horizontal = node.props.scrollDirection === "horizontal";
      if (!(horizontal ? c.boundedW : c.boundedH)) {
        const dim = horizontal ? "width" : "height";
        push(
          "error",
          "layout/unbounded-scroll",
          `${node.type} has an unbounded ${dim} (it sits inside a ${horizontal ? "Row" : "Column"} or another scroll view). Flutter throws "${horizontal ? "Horizontal" : "Vertical"} viewport was given unbounded ${dim}". Wrap it in Expanded, give it a fixed ${dim}, or turn on shrinkWrap.`,
          node.id,
        );
      }
    }

    if (node.type === "TextField" && !c.boundedW) {
      push(
        "error",
        "layout/unbounded-textfield",
        "TextField has an unbounded width (it sits inside a Row). Flutter throws \"InputDecorator ... unbounded width\". Wrap it in Expanded or give it a fixed width.",
        node.id,
      );
    }

    if ((node.type === "ListTile" || node.type === "Slider" || node.type === "RadioGroup") && !c.boundedW) {
      push(
        "error",
        "layout/unbounded-width",
        `${node.type} needs a bounded width, but it sits inside a Row (unbounded width). Flutter throws "BoxConstraints forces an infinite width". Wrap it in Expanded or give it a fixed width.`,
        node.id,
      );
    }

    if (node.type === "Button" && (node.props.minWidth === "infinity" || node.props.minHeight === "infinity")) {
      const wBad = node.props.minWidth === "infinity" && !c.boundedW;
      const hBad = node.props.minHeight === "infinity" && !c.boundedH;
      if (wBad || hBad) {
        push(
          "error",
          "layout/infinite-in-unbounded",
          `Button has an infinite minimum ${wBad ? "width" : "height"} but its parent gives it an unbounded ${wBad ? "width" : "height"} (it sits inside a ${wBad ? "Row" : "Column"}). Flutter throws "BoxConstraints forces an infinite ${wBad ? "width" : "height"}". Wrap the button in Expanded instead.`,
          node.id,
        );
      }
    }

    if ((node.type === "Row" || node.type === "Column") && node.props.crossAxisAlignment === "stretch") {
      const crossBounded = node.type === "Column" ? c.boundedW : c.boundedH;
      if (!crossBounded) {
        push(
          "error",
          "layout/unbounded-stretch",
          `${node.type} uses crossAxisAlignment: stretch but its ${node.type === "Column" ? "width" : "height"} is unbounded. Flutter throws "infinite ${node.type === "Column" ? "width" : "height"}". Use a different alignment or constrain the size.`,
          node.id,
        );
      }
    }

    if ((node.type === "Container" || node.type === "SizedBox") && (node.props.width === "infinity" || node.props.height === "infinity")) {
      const wBad = node.props.width === "infinity" && !c.boundedW;
      const hBad = node.props.height === "infinity" && !c.boundedH;
      if (wBad || hBad) {
        push("warning", "layout/infinite-in-unbounded", `${node.type} is set to infinity ${wBad ? "width" : "height"} inside an unbounded parent; it will not render in Flutter.`, node.id);
      }
    }

    if (node.type === "Row" || node.type === "Column") {
      const axis = node.type === "Row" ? "w" : "h";
      const limit = avail[axis];
      if (limit !== null && c[axis === "w" ? "boundedW" : "boundedH"]) {
        let total = 0;
        let known = 0;
        for (const k of node.children) {
          const ext = isFlexChild(k) ? null : knownExtent(k, axis);
          if (ext !== null) {
            total += ext;
            known += 1;
          }
        }
        total += Math.max(0, node.children.length - 1) * node.props.spacing;
        if (known > 0 && total > limit) {
          push("warning", "layout/overflow", `Fixed-size children add up to ${Math.round(total)}px but only ${Math.round(limit)}px are available; this ${node.type} will overflow.`, node.id);
        }
      }
    }

    node.children.forEach((child) => {
      const cc = childConstraints(node, child, c);
      let next: Size = { w: avail.w, h: avail.h };
      if (node.type === "Row" && !isFlexChild(child)) next = { w: null, h: avail.h };
      if (node.type === "Column" && !isFlexChild(child)) next = { w: avail.w, h: null };
      if (node.type === "Padding") {
        const p = node.props.padding;
        next = { w: avail.w === null ? null : avail.w - p.left - p.right, h: avail.h === null ? null : avail.h - p.top - p.bottom };
      }
      if (node.type === "Container" || node.type === "SizedBox") {
        next = { w: isPx(node.props.width) ? node.props.width : next.w, h: isPx(node.props.height) ? node.props.height : next.h };
      }
      visit(child, node, cc, next);
    });
  };

  const chrome = scaffoldInsets(screen.scaffold);
  const safe = safeInsets(screen.scaffold);
  visit(expandInstances(doc, screen.root), null, SCREEN_CONSTRAINTS, { w: screen.width, h: screen.height - safe.top - safe.bottom - chrome.top - chrome.bottom });
}
