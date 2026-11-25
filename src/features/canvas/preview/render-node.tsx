import type { CSSProperties, ReactNode } from "react";
import {
  hexToCss,
  resolveColorHex,
  resolveTextStyle,
  type Alignment,
  type BoxDecoration,
  type ColorValue,
  type Dimension,
  type EdgeInsets,
  type ThemeDefinition,
  type WidgetNode,
} from "@/core/document";
import { childConstraints, measureFill, withFlexTightness, type Constraints } from "@/core/layout";
import { PREVIEW_ICONS } from "./icons";

export type RenderContext = { theme: ThemeDefinition };

const ON_SURFACE = "#1C1B1F";
const PRIMARY = "#6750A4";

const color = (c: ColorValue | undefined, ctx: RenderContext, fallback?: string): string | undefined => {
  const hex = resolveColorHex(c, ctx.theme);
  return hex ? hexToCss(hex) : fallback;
};

const px = (n: number) => `${n}px`;
const insets = (e: EdgeInsets | undefined) => (e ? `${e.top}px ${e.right}px ${e.bottom}px ${e.left}px` : undefined);

const MAIN: Record<string, CSSProperties["justifyContent"]> = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  spaceBetween: "space-between",
  spaceAround: "space-around",
  spaceEvenly: "space-evenly",
};
const CROSS: Record<string, CSSProperties["alignItems"]> = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  stretch: "stretch",
};

function alignmentStyle(a: Alignment): CSSProperties {
  const v = a.startsWith("top") ? "flex-start" : a.startsWith("bottom") ? "flex-end" : "center";
  const h = a.endsWith("Left") ? "flex-start" : a.endsWith("Right") ? "flex-end" : "center";
  return { display: "flex", flexDirection: "row", justifyContent: h, alignItems: v };
}

/** CSS size for one axis: fixed px, fill (100%, minus margins), or the natural fallback. */
function sizeValue(fixed: Dimension | undefined, fill: boolean, marginTotal: number, fallback: string): string {
  if (fill) return marginTotal > 0 ? `calc(100% - ${marginTotal}px)` : "100%";
  if (typeof fixed === "number") return px(fixed);
  return fallback;
}

function decorationStyle(d: BoxDecoration | undefined, ctx: RenderContext): CSSProperties {
  if (!d) return {};
  const style: CSSProperties = {};
  const bg = color(d.color, ctx);
  if (bg) style.background = bg;
  if (d.border) style.border = `${d.border.width}px solid ${color(d.border.color, ctx, "#000")}`;
  if (d.borderRadius !== undefined) style.borderRadius = px(d.borderRadius);
  if (d.boxShadow?.length) {
    style.boxShadow = d.boxShadow
      .map((s) => `${s.offsetX}px ${s.offsetY}px ${s.blurRadius}px ${s.spreadRadius}px ${color(s.color, ctx, "rgba(0,0,0,.25)")}`)
      .join(", ");
  }
  return style;
}

function common(node: WidgetNode): Record<string, unknown> {
  return {
    "data-node-id": node.id,
    "data-node-type": node.type === "Unsupported" ? node.originalType : node.type,
    "data-hidden": node.editor?.hidden ? "true" : undefined,
    "data-locked": node.editor?.locked ? "true" : undefined,
  };
}

const BASE: CSSProperties = { boxSizing: "border-box", flexShrink: 0 };

function renderChildren(node: WidgetNode, c: Constraints, ctx: RenderContext, axis?: "row" | "column"): ReactNode[] {
  return node.children.map((child) => renderNode(child, childConstraints(node, child, c), ctx, axis));
}

function gridAlign(a: Alignment): CSSProperties {
  const v = a.startsWith("top") ? "start" : a.startsWith("bottom") ? "end" : "center";
  const h = a.endsWith("Left") ? "start" : a.endsWith("Right") ? "end" : "center";
  return { justifySelf: h, alignSelf: v };
}

/** Pure projection of a document node to React/CSS. Never reads editor state; interaction is attached by the canvas. */
export function renderNode(node: WidgetNode, c: Constraints, ctx: RenderContext, parentAxis?: "row" | "column"): ReactNode {
  const attrs = common(node);
  const hidden: CSSProperties = node.editor?.hidden ? { display: "none" } : {};

  switch (node.type) {
    case "Text": {
      const s = resolveTextStyle(node.props.style, ctx.theme);
      const style: CSSProperties = {
        ...BASE,
        ...hidden,
        fontFamily: "Roboto, system-ui, -apple-system, sans-serif",
        fontSize: px(s.fontSize ?? 14),
        fontWeight: s.fontWeight ?? 400,
        fontStyle: s.fontStyle ?? "normal",
        color: color(s.color, ctx, ON_SURFACE),
        lineHeight: s.height ?? 1.25,
        letterSpacing: s.letterSpacing !== undefined ? px(s.letterSpacing) : undefined,
        textAlign: node.props.textAlign ?? "left",
        whiteSpace: "pre-wrap",
        overflowWrap: "break-word",
        margin: 0,
      };
      if (node.props.maxLines) {
        Object.assign(style, {
          display: node.editor?.hidden ? "none" : "-webkit-box",
          WebkitLineClamp: node.props.maxLines,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
        });
      } else if (node.props.overflow === "ellipsis") {
        Object.assign(style, { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" });
      } else if (node.props.overflow === "clip") {
        Object.assign(style, { overflow: "hidden", whiteSpace: "nowrap" });
      }
      return (
        <div key={node.id} {...attrs} style={style}>
          {node.props.text}
        </div>
      );
    }

    case "Icon": {
      const Icon = PREVIEW_ICONS[node.props.icon];
      const size = node.props.size ?? 24;
      return (
        <div
          key={node.id}
          {...attrs}
          style={{ ...BASE, ...hidden, width: size, height: size, display: node.editor?.hidden ? "none" : "flex", alignItems: "center", justifyContent: "center", color: color(node.props.color, ctx, ON_SURFACE) }}
        >
          <Icon size={size} strokeWidth={2} aria-hidden />
        </div>
      );
    }

    case "Button": {
      const { variant, enabled, label } = node.props;
      const filled = variant === "filled";
      const elevated = variant === "elevated";
      const style: CSSProperties = {
        ...BASE,
        ...hidden,
        display: node.editor?.hidden ? "none" : "flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: 64,
        height: 40,
        padding: "0 24px",
        borderRadius: 20,
        fontFamily: "Roboto, system-ui, sans-serif",
        fontSize: 14,
        fontWeight: 500,
        whiteSpace: "nowrap",
        background: filled ? PRIMARY : elevated ? "#F7F2FA" : "transparent",
        color: filled ? "#FFFFFF" : PRIMARY,
        border: variant === "outlined" ? "1px solid #79747E" : "none",
        boxShadow: elevated ? "0 1px 3px rgba(0,0,0,.3)" : undefined,
        opacity: enabled ? 1 : 0.38,
      };
      return (
        <div key={node.id} {...attrs} style={style}>
          {label}
        </div>
      );
    }

    case "Container": {
      const fill = measureFill(node, c);
      const p = node.props;
      const marginW = (p.margin?.left ?? 0) + (p.margin?.right ?? 0);
      const marginH = (p.margin?.top ?? 0) + (p.margin?.bottom ?? 0);
      const layout: CSSProperties = p.alignment
        ? alignmentStyle(p.alignment)
        : { display: "flex", flexDirection: "column", alignItems: "flex-start" };
      const style: CSSProperties = {
        ...BASE,
        ...layout,
        ...decorationStyle(p.decoration, ctx),
        width: sizeValue(p.width, fill.w, marginW, "fit-content"),
        height: sizeValue(p.height, fill.h, marginH, "auto"),
        padding: insets(p.padding),
        margin: insets(p.margin),
        ...hidden,
      };
      return (
        <div key={node.id} {...attrs} style={style}>
          {renderChildren(node, c, ctx)}
        </div>
      );
    }

    case "Row":
    case "Column": {
      const fill = measureFill(node, c);
      const isRow = node.type === "Row";
      const p = node.props;
      const style: CSSProperties = {
        ...BASE,
        display: "flex",
        flexDirection: isRow ? "row" : "column",
        justifyContent: MAIN[p.mainAxisAlignment],
        alignItems: CROSS[p.crossAxisAlignment],
        gap: p.spacing,
        width: fill.w ? "100%" : "fit-content",
        height: fill.h ? "100%" : "auto",
        ...hidden,
      };
      return (
        <div key={node.id} {...attrs} style={style}>
          {renderChildren(node, c, ctx, isRow ? "row" : "column")}
        </div>
      );
    }

    case "Padding": {
      const fill = measureFill(node, c);
      const style: CSSProperties = {
        ...BASE,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        padding: insets(node.props.padding),
        width: fill.w ? "100%" : "fit-content",
        height: fill.h ? "100%" : "auto",
        ...hidden,
      };
      return (
        <div key={node.id} {...attrs} style={style}>
          {renderChildren(node, c, ctx)}
        </div>
      );
    }

    case "SizedBox": {
      const fill = measureFill(node, c);
      const style: CSSProperties = {
        ...BASE,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        width: sizeValue(node.props.width, fill.w, 0, node.children.length ? "fit-content" : "0px"),
        height: sizeValue(node.props.height, fill.h, 0, node.children.length ? "auto" : "0px"),
        ...hidden,
      };
      return (
        <div key={node.id} {...attrs} style={style}>
          {renderChildren(node, c, ctx)}
        </div>
      );
    }

    case "Center":
    case "Align": {
      const fill = measureFill(node, c);
      const alignment: Alignment = node.type === "Center" ? "center" : node.props.alignment;
      const style: CSSProperties = {
        ...BASE,
        ...alignmentStyle(alignment),
        width: fill.w ? "100%" : "fit-content",
        height: fill.h ? "100%" : "auto",
        ...hidden,
      };
      return (
        <div key={node.id} {...attrs} style={style}>
          {renderChildren(node, c, ctx)}
        </div>
      );
    }

    case "Stack": {
      const fill = measureFill(node, c);
      const style: CSSProperties = {
        ...BASE,
        position: "relative",
        display: "grid",
        width: fill.w ? "100%" : "fit-content",
        height: fill.h ? "100%" : "auto",
        ...hidden,
      };
      const flowStyle: CSSProperties = { gridArea: "1 / 1", ...gridAlign(node.props.alignment) };
      return (
        <div key={node.id} {...attrs} style={style}>
          {node.children.map((child) => {
            const rendered = renderNode(child, childConstraints(node, child, c), ctx);
            if (child.type === "Positioned") return rendered;
            const expand = node.props.fit === "expand";
            return (
              <div key={child.id} style={{ ...flowStyle, display: "flex", width: expand ? "100%" : undefined, height: expand ? "100%" : undefined }}>
                {rendered}
              </div>
            );
          })}
        </div>
      );
    }

    case "Positioned": {
      const p = node.props;
      const style: CSSProperties = {
        ...BASE,
        position: "absolute",
        left: p.left,
        top: p.top,
        right: p.right,
        bottom: p.bottom,
        width: p.width,
        height: p.height,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        ...hidden,
      };
      return (
        <div key={node.id} {...attrs} style={style}>
          {renderChildren(node, c, ctx)}
        </div>
      );
    }

    case "Expanded":
    case "Flexible": {
      const tight = node.type === "Expanded" || node.props.fit === "tight";
      const axis = parentAxis ?? "column";
      const style: CSSProperties = {
        ...BASE,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        flex: tight ? `${node.props.flex} 1 0%` : "0 1 auto",
        minWidth: 0,
        minHeight: 0,
        ...hidden,
      };
      const child = node.children[0];
      return (
        <div key={node.id} {...attrs} style={style}>
          {child && renderNode(child, withFlexTightness(node, axis, childConstraints(node, child, c)), ctx)}
        </div>
      );
    }

    case "Spacer":
      return <div key={node.id} {...attrs} style={{ ...BASE, flex: `${node.props.flex} 1 0%`, minWidth: 0, minHeight: 0, ...hidden }} />;

    case "Unsupported":
      return (
        <div
          key={node.id}
          {...attrs}
          title={`Unsupported widget: ${node.originalType}`}
          style={{
            ...BASE,
            ...hidden,
            padding: "6px 8px",
            border: "1px dashed #e5484d",
            color: "#e5484d",
            background: "rgba(229,72,77,.08)",
            fontFamily: "ui-monospace, monospace",
            fontSize: 11,
          }}
        >
          Unsupported: {node.originalType}
        </div>
      );
  }
}
