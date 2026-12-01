import { Fragment, type CSSProperties, type ReactNode } from "react";
import {
  dataRow,
  fillPlaceholders,
  hexToCss,
  resolveColorHex,
  resolveTextStyle,
  selectableNodeId,
  type Alignment,
  type DataSet,
  type AssetDefinition,
  type BoxDecoration,
  type ColorValue,
  type Dimension,
  type EdgeInsets,
  type Radius,
  type TextStyleProps,
  type StateVariable,
  type CustomWidgetDefinition,
  customSlotBlocks,
  builtinSlotBlock,
  customNodeValue,
  hasConditions,
  type ThemeDefinition,
  type WidgetNode,
} from "@/core/document";
import { childConstraints, measureFill, withFlexTightness, type Constraints } from "@/core/layout";
import type { MaterialScheme } from "@/core/theme";
import { PREVIEW_ICONS } from "./icons";
import { applyResponsive, responsiveHidden, type Breakpoint } from "@/core/document/responsive";
import { hasEntrance } from "@/core/document/animation";
import { applyPropRules, previewVisibility } from "./conditions";
import { applyStateToNode } from "./state-props";

export type RenderContext = {
  theme: ThemeDefinition;
  scheme: MaterialScheme;
  /** Browser URLs of the imported images, by asset id (filled in asynchronously by the canvas). */
  assetUrls?: Readonly<Record<string, string>>;
  assets?: readonly AssetDefinition[];
  /** Inside a list/grid item template: the current sample row, for `{{field}}` placeholders. */
  item?: Readonly<Record<string, string>>;
  /** State variables: bound widgets show their initial value and `{{state.x}}` is filled in. */
  variables?: readonly StateVariable[];
  /** Custom widget definitions: an instance is drawn as a named box with its props. */
  customWidgets?: readonly CustomWidgetDefinition[];
  /** Conditional UI: a widget whose visibility condition is false is left out (or keeps its space) and prop rules apply, with variables at their initial values. Off = every widget shows its normal value. */
  conditions?: boolean;
  /** The breakpoint the canvas renders: responsive visibility and prop overrides follow it. Default is mobile. */
  breakpoint?: Breakpoint;
};

const color = (c: ColorValue | undefined, ctx: RenderContext, fallback?: string): string | undefined => {
  const hex = resolveColorHex(c, ctx.theme, ctx.scheme);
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

const radiusCss = (r: Radius): string => (typeof r === "number" ? px(r) : `${r.topLeft}px ${r.topRight}px ${r.bottomRight}px ${r.bottomLeft}px`);

/** Alignment as a vector in [-1, 1]². */
const ALIGN_VECTOR: Record<Alignment, [number, number]> = {
  topLeft: [-1, -1], topCenter: [0, -1], topRight: [1, -1],
  centerLeft: [-1, 0], center: [0, 0], centerRight: [1, 0],
  bottomLeft: [-1, 1], bottomCenter: [0, 1], bottomRight: [1, 1],
};

function gradientCss(g: NonNullable<BoxDecoration["gradient"]>, from: string, to: string): string {
  const { begin, end } = g;
  if (g.kind === "radial" || g.kind === "sweep") {
    const [cx, cy] = ALIGN_VECTOR[begin];
    const at = `${((cx + 1) / 2) * 100}% ${((cy + 1) / 2) * 100}%`;
    if (g.kind === "sweep") return `conic-gradient(from 90deg at ${at}, ${from}, ${to})`; // Flutter starts at 3 o'clock, CSS at 12
    // Flutter's radius is a fraction of the shortest side (0.5 = reaches the nearest edge when centered).
    return `radial-gradient(circle closest-side at ${at}, ${from}, ${to} ${((g.radius ?? 0.5) / 0.5) * 100}%)`;
  }
  const [bx, by] = ALIGN_VECTOR[begin];
  const [ex, ey] = ALIGN_VECTOR[end];
  const dx = ex - bx;
  const dy = ey - by;
  if (dx !== 0 && dy !== 0) return `linear-gradient(to ${dy > 0 ? "bottom" : "top"} ${dx > 0 ? "right" : "left"}, ${from}, ${to})`;
  if (dx === 0 && dy === 0) return `linear-gradient(${from}, ${to})`;
  const angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
  return `linear-gradient(${(angle + 360) % 360}deg, ${from}, ${to})`;
}

/** CSS of a text style (theme style first, explicit fields on top) laid over `base`: what the TextField's text, label and hint use. */
function textStyleCss(style: TextStyleProps | undefined, ctx: RenderContext, base: CSSProperties): CSSProperties {
  if (!style) return base;
  const s = resolveTextStyle(style, ctx.theme);
  const css: CSSProperties = { ...base };
  if (s.fontSize !== undefined) css.fontSize = px(s.fontSize);
  if (s.fontWeight !== undefined) css.fontWeight = s.fontWeight;
  if (s.fontStyle !== undefined) css.fontStyle = s.fontStyle;
  if (s.fontFamily) css.fontFamily = `${s.fontFamily}, Roboto, system-ui, sans-serif`;
  if (s.color) css.color = color(s.color, ctx, String(base.color ?? ""));
  if (s.letterSpacing !== undefined) css.letterSpacing = px(s.letterSpacing);
  if (s.decoration) css.textDecoration = s.decoration === "lineThrough" ? "line-through" : s.decoration;
  if (s.height !== undefined) css.lineHeight = s.height;
  return css;
}

function decorationStyle(d: BoxDecoration | undefined, ctx: RenderContext): CSSProperties {
  if (!d) return {};
  const style: CSSProperties = {};
  const bg = color(d.color, ctx);
  if (bg) style.backgroundColor = bg;
  if (d.gradient) {
    const from = color(d.gradient.from, ctx, ctx.scheme.primary) ?? ctx.scheme.primary;
    const to = color(d.gradient.to, ctx, ctx.scheme.primaryContainer) ?? ctx.scheme.primaryContainer;
    style.backgroundImage = gradientCss(d.gradient, from, to);
  }
  if (d.border) style.border = `${d.border.width}px solid ${color(d.border.color, ctx, "#000")}`;
  if (d.borderSides) {
    for (const [side, key] of [["top", "borderTop"], ["right", "borderRight"], ["bottom", "borderBottom"], ["left", "borderLeft"]] as const) {
      const s = d.borderSides[side];
      if (s) style[key] = `${s.width}px solid ${color(s.color, ctx, "#000")}`;
    }
  }
  if (d.shape === "circle") style.borderRadius = "50%";
  else if (d.borderRadius !== undefined) style.borderRadius = radiusCss(d.borderRadius);
  if (d.boxShadow?.length) {
    style.boxShadow = d.boxShadow
      .map((s) => `${s.offsetX}px ${s.offsetY}px ${s.blurRadius}px ${s.spreadRadius}px ${color(s.color, ctx, "rgba(0,0,0,.25)")}`)
      .join(", ");
  }
  return style;
}

const dimCss = (d: Dimension | undefined): string | undefined => (typeof d === "number" ? px(d) : undefined);

function common(node: WidgetNode): Record<string, unknown> {
  return {
    // Nodes inside an expanded component instance report the instance as their selectable id.
    "data-node-id": selectableNodeId(node.id),
    "data-node-type": node.type === "Unsupported" ? node.originalType : node.type,
    "data-hidden": node.editor?.hidden ? "true" : undefined,
    "data-locked": node.editor?.locked ? "true" : undefined,
    "data-conditional": hasConditions(node) ? "true" : undefined,
  };
}

const BASE: CSSProperties = { boxSizing: "border-box", flexShrink: 0 };

function renderChildren(node: WidgetNode, c: Constraints, ctx: RenderContext, axis?: "row" | "column"): ReactNode[] {
  return node.children.map((child) => renderNode(child, childConstraints(node, child, c), ctx, axis));
}

/** A list with sample data: its first child is the item template, rendered once per row. */
function renderRows(node: WidgetNode, data: DataSet, c: Constraints, ctx: RenderContext, axis: "row" | "column"): ReactNode[] {
  const template = node.children[0];
  if (!template) return [];
  // Same document id for every copy (selection maps to the template), so each copy gets its own React key.
  return data.rows.map((_, i) => <Fragment key={i}>{renderNode(template, childConstraints(node, template, c), { ...ctx, item: dataRow(data, i) }, axis)}</Fragment>);
}

function gridAlign(a: Alignment): CSSProperties {
  const v = a.startsWith("top") ? "start" : a.startsWith("bottom") ? "end" : "center";
  const h = a.endsWith("Left") ? "start" : a.endsWith("Right") ? "end" : "center";
  return { justifySelf: h, alignSelf: v };
}

/** Pure projection of a document node to React/CSS. Never reads editor state; interaction is attached by the canvas. */
export function renderNode(source: WidgetNode, c: Constraints, ctx: RenderContext, parentAxis?: "row" | "column"): ReactNode {
  const breakpoint = ctx.breakpoint ?? "mobile";
  if (responsiveHidden(source, breakpoint)) return null;
  const variables = ctx.variables ?? [];
  const visibility = ctx.conditions ? previewVisibility(source, variables) : "shown";
  if (visibility === "remove") return null;
  if (visibility === "keepSpace") {
    // The space stays: the widget is laid out as usual but invisible (and not clickable).
    return (
      <div key={source.id} data-conditional-hidden="true" style={{ display: "contents", visibility: "hidden", pointerEvents: "none" }}>
        {renderNode({ ...source, visibleWhen: undefined }, c, ctx, parentAxis)}
      </div>
    );
  }
  const withBreakpoint = breakpoint === "mobile" ? source : applyResponsive(source, breakpoint);
  const node = applyStateToNode(ctx.conditions ? applyPropRules(withBreakpoint, variables) : withBreakpoint, variables);
  const attrs = common(node);
  const hidden: CSSProperties = node.editor?.hidden ? { display: "none" } : {};
  const animation = hasEntrance(node.animation) ? { animationName: `studio-${node.animation!.preset}`, animationDuration: `${node.animation!.durationMs}ms`, animationTimingFunction: "ease-out", animationFillMode: "both" as const } : {};

  switch (node.type) {
    case "Text": {
      const s = resolveTextStyle(node.props.style, ctx.theme);
      const style: CSSProperties = {
        ...BASE,
        ...hidden, ...animation,
        fontFamily: s.fontFamily ? `${s.fontFamily}, Roboto, system-ui, sans-serif` : "Roboto, system-ui, -apple-system, sans-serif",
        fontSize: px(s.fontSize ?? 14),
        fontWeight: s.fontWeight ?? 400,
        fontStyle: s.fontStyle ?? "normal",
        color: color(s.color, ctx, ctx.scheme.onSurface),
        lineHeight: s.height ?? 1.25,
        letterSpacing: s.letterSpacing !== undefined ? px(s.letterSpacing) : undefined,
        wordSpacing: s.wordSpacing !== undefined ? px(s.wordSpacing) : undefined,
        textDecoration: s.decoration === "lineThrough" ? "line-through" : s.decoration,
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
      if (node.props.softWrap === false) style.whiteSpace = "nowrap";
      return (
        <div key={node.id} {...attrs} style={style} aria-label={node.props.semanticsLabel}>
          {fillPlaceholders(node.props.text, ctx.item)}
        </div>
      );
    }

    case "Icon": {
      const Icon = PREVIEW_ICONS[node.props.icon];
      const size = node.props.size ?? 24;
      const fill = measureFill(node, c);
      return (
        <div
          key={node.id}
          {...attrs}
          style={{ ...BASE, ...hidden, ...animation, width: fill.w ? "100%" : size, height: fill.h ? "100%" : size, display: node.editor?.hidden ? "none" : "flex", alignItems: "center", justifyContent: "center", color: color(node.props.color, ctx, ctx.scheme.onSurface) }}
        >
          <Icon size={size} strokeWidth={2} aria-hidden />
        </div>
      );
    }

    case "Button": {
      const p = node.props;
      const filled = p.variant === "filled";
      const elevated = p.variant === "elevated";
      const fill = measureFill(node, c);
      const defaultFg = filled ? ctx.scheme.onPrimary : ctx.scheme.primary;
      const defaultBg = filled ? ctx.scheme.primary : elevated ? ctx.scheme.surfaceContainerLow : "transparent";
      const defaultElevation = elevated ? 1 : 0;
      const elevation = p.elevation ?? defaultElevation;
      const side = p.side
        ? `${p.side.width}px solid ${color(p.side.color, ctx, ctx.scheme.outline)}`
        : p.variant === "outlined"
          ? `1px solid ${ctx.scheme.outline}`
          : "none";
      const style: CSSProperties = {
        ...BASE,
        ...hidden, ...animation,
        display: node.editor?.hidden ? "none" : "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        minWidth: typeof p.minWidth === "number" ? p.minWidth : 64,
        minHeight: typeof p.minHeight === "number" ? p.minHeight : 40,
        width: fill.w ? "100%" : undefined,
        height: fill.h ? "100%" : undefined,
        padding: p.padding ? insets(p.padding) : p.icon ? "0 24px 0 16px" : "0 24px",
        borderRadius: p.borderRadius ?? 20,
        fontFamily: "Roboto, system-ui, sans-serif",
        fontSize: p.fontSize ?? 14,
        fontWeight: p.fontWeight ?? 500,
        whiteSpace: "nowrap",
        background: color(p.backgroundColor, ctx, defaultBg),
        color: color(p.foregroundColor, ctx, defaultFg),
        border: side,
        boxShadow: elevation > 0 ? `0 ${elevation / 2}px ${elevation * 1.5}px rgba(0,0,0,.3)` : undefined,
        opacity: p.enabled ? 1 : 0.38,
      };
      const Icon = p.icon ? PREVIEW_ICONS[p.icon] : null;
      return (
        <div key={node.id} {...attrs} style={style}>
          {Icon && <Icon size={p.iconSize ?? 18} color={color(p.iconColor, ctx)} aria-hidden />}
          {fillPlaceholders(p.label, ctx.item)}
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
      // `BoxShape.circle` paints the largest circle that fits, centered: a 48 × 393 box shows a 48px circle, not an ellipse.
      const circle = p.decoration?.shape === "circle";
      const paint = decorationStyle(p.decoration, ctx);
      const circlePaint: CSSProperties = circle
        ? {
            backgroundColor: paint.backgroundColor,
            backgroundImage: paint.backgroundImage,
            border: paint.border,
            boxShadow: paint.boxShadow,
            borderRadius: "50%",
          }
        : {};
      const wide = !(typeof p.width === "number" && typeof p.height === "number" && p.width < p.height);
      const style: CSSProperties = {
        ...BASE,
        ...layout,
        ...(circle ? { backgroundColor: undefined, backgroundImage: undefined, border: undefined, boxShadow: undefined, borderRadius: undefined, position: "relative" as const } : paint),
        width: sizeValue(p.width, fill.w, marginW, "fit-content"),
        height: sizeValue(p.height, fill.h, marginH, "auto"),
        // A parent that forces the size (a stretched Column, `Expanded`) wins over the container's own min/max, as in Flutter.
        minWidth: c.tightW ? undefined : dimCss(p.constraints?.minWidth),
        maxWidth: c.tightW ? undefined : dimCss(p.constraints?.maxWidth),
        minHeight: c.tightH ? undefined : dimCss(p.constraints?.minHeight),
        maxHeight: c.tightH ? undefined : dimCss(p.constraints?.maxHeight),
        padding: insets(p.padding),
        margin: insets(p.margin),
        overflow: p.clipBehavior && p.clipBehavior !== "none" ? "hidden" : undefined,
        ...hidden, ...animation,
      };
      return (
        <div key={node.id} {...attrs} style={style}>
          {circle && <span aria-hidden style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", boxSizing: "border-box", pointerEvents: "none", ...(wide ? { height: "100%", aspectRatio: "1", maxWidth: "100%" } : { width: "100%", aspectRatio: "1", maxHeight: "100%" }), ...circlePaint }} />}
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
        ...hidden, ...animation,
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
        ...hidden, ...animation,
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
        ...hidden, ...animation,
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
      // A size factor makes Flutter size the box to `factor × child` instead of expanding.
      const hasW = node.props.widthFactor !== undefined;
      const hasH = node.props.heightFactor !== undefined;
      const style: CSSProperties = {
        ...BASE,
        ...alignmentStyle(alignment),
        width: fill.w && !hasW ? "100%" : "fit-content",
        height: fill.h && !hasH ? "100%" : "auto",
        ...hidden, ...animation,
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
        overflow: node.props.clipBehavior === "none" ? "visible" : "hidden",
        ...hidden, ...animation,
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
        ...hidden, ...animation,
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
        ...hidden, ...animation,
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

    case "Image": {
      const p = node.props;
      const fill = measureFill(node, c);
      const src = p.asset ? ctx.assetUrls?.[p.asset] : p.url === undefined ? undefined : fillPlaceholders(p.url, ctx.item);
      const natural = p.asset ? ctx.assets?.find((a) => a.id === p.asset) : undefined;
      const dim = (value: typeof p.width, fillAxis: boolean, naturalPx: number | undefined) =>
        fillAxis ? "100%" : typeof value === "number" ? px(value) : naturalPx !== undefined ? px(naturalPx) : "auto";
      const width = dim(p.width, fill.w, p.height === undefined ? natural?.width : undefined);
      const height = dim(p.height, fill.h, p.width === undefined ? natural?.height : undefined);
      const base: CSSProperties = {
        ...BASE,
        ...hidden, ...animation,
        display: node.editor?.hidden ? "none" : "block",
        width,
        height,
        maxWidth: "100%",
        borderRadius: p.borderRadius !== undefined ? radiusCss(p.borderRadius) : undefined,
        overflow: "hidden",
      };
      if (!src) {
        // Like Flutter's Placeholder: a crossed box (missing asset, no source yet, or still loading).
        return (
          <div key={node.id} {...attrs} role="img" aria-label={p.semanticLabel ?? "Image placeholder"} style={{ ...base, width: width === "auto" ? 100 : width, height: height === "auto" ? 100 : height, border: `1px solid ${ctx.scheme.outline}`, color: ctx.scheme.outline }}>
            <svg width="100%" height="100%" preserveAspectRatio="none" aria-hidden>
              <line x1="0" y1="0" x2="100%" y2="100%" stroke="currentColor" />
              <line x1="100%" y1="0" x2="0" y2="100%" stroke="currentColor" />
            </svg>
          </div>
        );
      }
      const FIT: Record<string, CSSProperties["objectFit"]> = { cover: "cover", contain: "contain", fill: "fill", fitWidth: "cover", fitHeight: "cover", none: "none", scaleDown: "scale-down" };
      return (
        // eslint-disable-next-line @next/next/no-img-element -- canvas preview of user images (blob/remote URLs), not a page asset
        <img key={node.id} {...attrs} src={src} alt={p.semanticLabel ?? ""} draggable={false} referrerPolicy="no-referrer" style={{ ...base, objectFit: FIT[p.fit] }} />
      );
    }

    case "Divider": {
      const p = node.props;
      const fill = measureFill(node, c);
      const indent = (p.indent ?? 0) + (p.endIndent ?? 0);
      return (
        <div
          key={node.id}
          {...attrs}
          style={{
            ...BASE,
            ...hidden, ...animation,
            display: node.editor?.hidden ? "none" : "flex",
            alignItems: "center",
            height: p.height ?? 16,
            width: fill.w ? (indent > 0 ? `calc(100% - ${indent}px)` : "100%") : 0,
            marginLeft: p.indent ?? 0,
            marginRight: p.endIndent ?? 0,
          }}
        >
          <div style={{ height: p.thickness ?? 1, width: "100%", background: color(p.color, ctx, ctx.scheme.outlineVariant) }} />
        </div>
      );
    }

    case "IconButton": {
      const p = node.props;
      const Icon = PREVIEW_ICONS[p.icon];
      const size = p.size ?? 24;
      const fill = measureFill(node, c);
      const variantStyle: CSSProperties =
        p.variant === "filled"
          ? { background: ctx.scheme.primary, color: ctx.scheme.onPrimary }
          : p.variant === "filledTonal"
            ? { background: ctx.scheme.secondaryContainer, color: ctx.scheme.onSecondaryContainer }
            : p.variant === "outlined"
              ? { border: `1px solid ${ctx.scheme.outline}`, color: ctx.scheme.onSurfaceVariant }
              : { color: ctx.scheme.onSurfaceVariant };
      return (
        <div
          key={node.id}
          {...attrs}
          title={p.tooltip}
          style={{
            ...BASE,
            ...hidden, ...animation,
            display: node.editor?.hidden ? "none" : "flex",
            alignItems: "center",
            justifyContent: "center",
            width: fill.w ? "100%" : Math.max(48, size + 16),
            height: fill.h ? "100%" : Math.max(48, size + 16),
            borderRadius: fill.w || fill.h ? 24 : "50%",
            ...variantStyle,
            ...(p.color ? { color: color(p.color, ctx) } : {}),
            opacity: p.enabled ? 1 : 0.38,
          }}
        >
          <Icon size={size} strokeWidth={2} aria-hidden />
        </div>
      );
    }

    case "TextField": {
      const p = node.props;
      const fill = measureFill(node, c);
      const Prefix = p.prefixIcon ? PREVIEW_ICONS[p.prefixIcon] : null;
      const Suffix = p.suffixIcon ? PREVIEW_ICONS[p.suffixIcon] : null;
      const lines = Math.max(p.minLines ?? 1, p.maxLines ?? 1);
      const textValue = (p as { value?: string }).value ?? "";
      const filledText = textValue !== "";
      const border =
        p.border === "outline"
          ? { border: `1px solid ${p.errorText ? ctx.scheme.error : ctx.scheme.outline}`, borderRadius: 4 }
          : p.border === "underline"
            ? { borderBottom: `1px solid ${p.errorText ? ctx.scheme.error : ctx.scheme.outline}`, borderRadius: "4px 4px 0 0" }
            : {};
      return (
        <div
          key={node.id}
          {...attrs}
          style={{ ...BASE, ...hidden, ...animation, display: node.editor?.hidden ? "none" : "flex", flexDirection: "column", gap: 4, width: fill.w ? "100%" : 200, maxHeight: "100%", minHeight: 0, fontFamily: "Roboto, system-ui, sans-serif", opacity: p.enabled ? 1 : 0.38 }}
        >
          <div
            style={{
              boxSizing: "border-box",
              display: "flex",
              alignItems: lines > 1 ? "flex-start" : "center",
              gap: 12,
              // Flutter sizes the field box to min(content, available height): a smaller `SizedBox` shrinks it, a taller one does not grow it.
              height: 56 + (lines - 1) * 24,
              flexShrink: 1,
              minHeight: 0,
              overflow: "hidden",
              padding: "8px 16px",
              background: p.filled ? color(p.fillColor, ctx, ctx.scheme.surfaceContainerHighest) : undefined,
              ...border,
            }}
          >
            {builtinSlotBlock(node, "prefix")?.children[0] ? <span {...common(builtinSlotBlock(node, "prefix") as WidgetNode)} style={{ display: "flex", flexShrink: 0 }}>{renderNode((builtinSlotBlock(node, "prefix") as { children: WidgetNode[] }).children[0], { boundedW: false, boundedH: false }, ctx)}</span> : Prefix && <Prefix size={p.prefixIconSize ?? 24} color={color(p.prefixIconColor, ctx, ctx.scheme.onSurfaceVariant)} aria-hidden />}
            {/* Flutter at rest (not focused): text present → floating label + text; empty → the label is the placeholder and the hint stays hidden. */}
            <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", textAlign: p.textAlign === "center" ? "center" : p.textAlign === "right" || p.textAlign === "end" ? "right" : "left" }}>
              {p.labelText && <span style={textStyleCss(p.labelStyle, ctx, { fontSize: filledText ? 12 : 16, lineHeight: filledText ? "16px" : "24px", color: p.errorText ? ctx.scheme.error : ctx.scheme.onSurfaceVariant })}>{p.labelText}</span>}
              {(filledText || !p.labelText) && (
                <span style={textStyleCss(filledText ? p.textStyle : p.hintStyle, ctx, { fontSize: 16, color: filledText ? ctx.scheme.onSurface : ctx.scheme.onSurfaceVariant, minHeight: 24, lineHeight: "24px" })}>
                  {filledText ? (p.obscureText ? "•".repeat(Math.min(textValue.length, 24)) : textValue) : (p.hintText ?? "")}
                </span>
              )}
            </div>
            {builtinSlotBlock(node, "suffix")?.children[0] ? <span {...common(builtinSlotBlock(node, "suffix") as WidgetNode)} style={{ display: "flex", flexShrink: 0 }}>{renderNode((builtinSlotBlock(node, "suffix") as { children: WidgetNode[] }).children[0], { boundedW: false, boundedH: false }, ctx)}</span> : Suffix && <Suffix size={p.suffixIconSize ?? 24} color={color(p.suffixIconColor, ctx, ctx.scheme.onSurfaceVariant)} aria-hidden />}
          </div>
          {(p.errorText || p.helperText) && (
            <span style={{ fontSize: 12, padding: "0 16px", color: p.errorText ? ctx.scheme.error : ctx.scheme.onSurfaceVariant }}>{p.errorText ?? p.helperText}</span>
          )}
        </div>
      );
    }

    case "Checkbox": {
      const p = node.props;
      const fill = measureFill(node, c);
      const active = color(p.activeColor, ctx, ctx.scheme.primary);
      return (
        <div
          key={node.id}
          {...attrs}
          style={{ ...BASE, ...hidden, ...animation, display: node.editor?.hidden ? "none" : "flex", alignItems: "center", justifyContent: "center", width: fill.w ? "100%" : 48, height: fill.h ? "100%" : 48, opacity: p.enabled ? 1 : 0.38 }}
        >
          <div
            style={{
              width: 18,
              height: 18,
              borderRadius: 2,
              display: "grid",
              placeItems: "center",
              border: p.value ? "none" : `2px solid ${p.enabled ? ctx.scheme.onSurfaceVariant : ctx.scheme.onSurface}`,
              background: p.value ? active : "transparent",
              color: ctx.scheme.onPrimary,
            }}
          >
            {p.value && <PREVIEW_ICONS.check size={14} strokeWidth={3} aria-hidden />}
          </div>
        </div>
      );
    }

    case "Switch": {
      const p = node.props;
      const fill = measureFill(node, c);
      const active = color(p.activeColor, ctx, ctx.scheme.primary);
      return (
        <div
          key={node.id}
          {...attrs}
          style={{ ...BASE, ...hidden, ...animation, display: node.editor?.hidden ? "none" : "flex", alignItems: "center", justifyContent: "center", width: fill.w ? "100%" : 52, height: fill.h ? "100%" : 40, opacity: p.enabled ? 1 : 0.38 }}
        >
          <div style={{ position: "relative", width: 52, height: 32, borderRadius: 16, background: p.value ? active : ctx.scheme.surfaceContainerHighest, border: p.value ? "none" : `2px solid ${ctx.scheme.outline}`, boxSizing: "border-box" }}>
            <div
              style={{
                position: "absolute",
                top: "50%",
                left: p.value ? 24 : 6,
                width: p.value ? 24 : 16,
                height: p.value ? 24 : 16,
                transform: p.value ? "translateY(-50%)" : "translate(-2px, -50%)",
                borderRadius: "50%",
                background: p.value ? ctx.scheme.onPrimary : ctx.scheme.outline,
              }}
            />
          </div>
        </div>
      );
    }

    case "ListTile": {
      const p = node.props;
      const fill = measureFill(node, c);
      const Lead = p.leadingIcon ? PREVIEW_ICONS[p.leadingIcon] : null;
      const Trail = p.trailingIcon ? PREVIEW_ICONS[p.trailingIcon] : null;
      const iconColor = color(p.iconColor, ctx, ctx.scheme.onSurfaceVariant);
      return (
        <div
          key={node.id}
          {...attrs}
          style={{
            ...BASE,
            ...hidden, ...animation,
            display: node.editor?.hidden ? "none" : "flex",
            alignItems: "center",
            gap: 16,
            width: fill.w ? "100%" : 280,
            minHeight: p.dense ? (p.subtitle ? 64 : 48) : p.subtitle ? 72 : 56,
            padding: "8px 16px",
            fontFamily: "Roboto, system-ui, sans-serif",
            opacity: p.enabled ? 1 : 0.38,
          }}
        >
          {builtinSlotBlock(node, "leading")?.children[0] ? <span {...common(builtinSlotBlock(node, "leading") as WidgetNode)} style={{ display: "flex", flexShrink: 0 }}>{renderNode((builtinSlotBlock(node, "leading") as { children: WidgetNode[] }).children[0], { boundedW: false, boundedH: false }, ctx)}</span> : Lead && <Lead size={24} color={iconColor} aria-hidden />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: p.dense ? 14 : 16, color: ctx.scheme.onSurface, lineHeight: 1.3 }}>{fillPlaceholders(p.title, ctx.item)}</div>
            {p.subtitle !== undefined && <div style={{ fontSize: 14, color: ctx.scheme.onSurfaceVariant, lineHeight: 1.3 }}>{fillPlaceholders(p.subtitle, ctx.item)}</div>}
          </div>
          {builtinSlotBlock(node, "trailing")?.children[0] ? <span {...common(builtinSlotBlock(node, "trailing") as WidgetNode)} style={{ display: "flex", flexShrink: 0 }}>{renderNode((builtinSlotBlock(node, "trailing") as { children: WidgetNode[] }).children[0], { boundedW: false, boundedH: false }, ctx)}</span> : Trail && <Trail size={24} color={iconColor} aria-hidden />}
        </div>
      );
    }

    case "RadioGroup": {
      const p = node.props;
      const fill = measureFill(node, c);
      const active = color(p.activeColor, ctx, ctx.scheme.primary);
      return (
        <div
          key={node.id}
          {...attrs}
          style={{ ...BASE, ...hidden, ...animation, display: node.editor?.hidden ? "none" : "flex", flexDirection: "column", width: fill.w ? "100%" : 240, fontFamily: "Roboto, system-ui, sans-serif", opacity: p.enabled ? 1 : 0.38 }}
        >
          {p.options.map((option, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 48, padding: "0 12px", fontSize: 16, color: ctx.scheme.onSurface }}>
              <span
                style={{
                  width: 20,
                  height: 20,
                  flexShrink: 0,
                  borderRadius: "50%",
                  border: `2px solid ${i === p.selected ? active : ctx.scheme.onSurfaceVariant}`,
                  display: "grid",
                  placeItems: "center",
                }}
              >
                {i === p.selected && <span style={{ width: 10, height: 10, borderRadius: "50%", background: active }} />}
              </span>
              <span>{fillPlaceholders(option, ctx.item)}</span>
            </div>
          ))}
        </div>
      );
    }

    case "Slider": {
      const p = node.props;
      const fill = measureFill(node, c);
      const ratio = p.max === p.min ? 0 : (p.value - p.min) / (p.max - p.min);
      const active = color(p.activeColor, ctx, ctx.scheme.primary);
      return (
        <div
          key={node.id}
          {...attrs}
          style={{ ...BASE, ...hidden, ...animation, display: node.editor?.hidden ? "none" : "flex", alignItems: "center", width: fill.w ? "100%" : 200, height: 40, padding: "0 10px", opacity: p.enabled ? 1 : 0.38 }}
        >
          <div style={{ position: "relative", flex: 1, height: 4, borderRadius: 2, background: ctx.scheme.surfaceContainerHighest }}>
            <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${ratio * 100}%`, borderRadius: 2, background: active }} />
            <div style={{ position: "absolute", left: `${ratio * 100}%`, top: "50%", width: 20, height: 20, marginLeft: -10, marginTop: -10, borderRadius: "50%", background: active }} />
          </div>
        </div>
      );
    }

    case "Card": {
      const p = node.props;
      const fill = measureFill(node, c);
      const margin = p.margin ?? { top: 4, right: 4, bottom: 4, left: 4 };
      const marginW = margin.left + margin.right;
      const marginH = margin.top + margin.bottom;
      const elevation = p.elevation ?? 1;
      const style: CSSProperties = {
        ...BASE,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        width: fill.w ? `calc(100% - ${marginW}px)` : "fit-content",
        height: fill.h ? `calc(100% - ${marginH}px)` : "auto",
        margin: insets(margin),
        background: color(p.color, ctx, ctx.scheme.surfaceContainerLow),
        borderRadius: p.borderRadius !== undefined ? radiusCss(p.borderRadius) : 12,
        boxShadow: elevation > 0 ? `0 ${elevation}px ${elevation * 3}px rgba(0,0,0,.3)` : undefined,
        overflow: p.clipBehavior && p.clipBehavior !== "none" ? "hidden" : undefined,
        ...hidden, ...animation,
      };
      return (
        <div key={node.id} {...attrs} style={style}>
          {renderChildren(node, c, ctx)}
        </div>
      );
    }

    case "Opacity": {
      const fill = measureFill(node, c);
      const style: CSSProperties = {
        ...BASE,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        width: fill.w ? "100%" : "fit-content",
        height: fill.h ? "100%" : "auto",
        opacity: node.props.opacity,
        ...hidden, ...animation,
      };
      return (
        <div key={node.id} {...attrs} style={style}>
          {renderChildren(node, c, ctx)}
        </div>
      );
    }

    case "AspectRatio": {
      const heightDriven = !c.boundedW && c.boundedH;
      const style: CSSProperties = {
        ...BASE,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        aspectRatio: String(node.props.aspectRatio),
        width: heightDriven ? "auto" : "100%",
        height: heightDriven ? "100%" : "auto",
        ...hidden, ...animation,
      };
      return (
        <div key={node.id} {...attrs} style={style}>
          {renderChildren(node, c, ctx)}
        </div>
      );
    }

    case "Wrap": {
      const p = node.props;
      const horizontal = p.direction === "horizontal";
      const fill = measureFill(node, c); // tight constraints (stretch, SizedBox, Expanded) make a Wrap fill that axis
      const style: CSSProperties = {
        ...BASE,
        display: "flex",
        flexWrap: "wrap",
        flexDirection: horizontal ? "row" : "column",
        justifyContent: MAIN[p.alignment],
        alignContent: MAIN[p.runAlignment],
        alignItems: CROSS[p.crossAxisAlignment],
        columnGap: horizontal ? p.spacing : p.runSpacing,
        rowGap: horizontal ? p.runSpacing : p.spacing,
        width: fill.w ? "100%" : "fit-content",
        maxWidth: horizontal && c.boundedW ? "100%" : undefined,
        height: fill.h ? "100%" : horizontal ? "auto" : "fit-content",
        maxHeight: !horizontal && c.boundedH ? "100%" : undefined,
        ...hidden, ...animation,
      };
      return (
        <div key={node.id} {...attrs} style={style}>
          {renderChildren(node, c, ctx)}
        </div>
      );
    }

    case "ListView":
    case "SingleChildScrollView": {
      const fill = measureFill(node, c);
      const horizontal = node.props.scrollDirection === "horizontal";
      const isList = node.type === "ListView";
      const style: CSSProperties = {
        ...BASE,
        display: "flex",
        flexDirection: horizontal ? "row" : "column",
        alignItems: horizontal ? "stretch" : "flex-start",
        gap: isList ? node.props.itemSpacing : undefined,
        padding: insets(node.props.padding),
        overflow: "auto",
        width: fill.w ? "100%" : "fit-content",
        height: fill.h ? "100%" : "auto",
        maxWidth: horizontal && c.boundedW ? "100%" : undefined,
        maxHeight: !horizontal && c.boundedH ? "100%" : undefined,
        ...hidden, ...animation,
      };
      return (
        <div key={node.id} {...attrs} style={style}>
          {isList && node.props.data ? renderRows(node, node.props.data, c, ctx, horizontal ? "row" : "column") : renderChildren(node, c, ctx, horizontal ? "row" : "column")}
        </div>
      );
    }

    case "GridView": {
      const p = node.props;
      const fill = measureFill(node, c);
      const horizontal = p.scrollDirection === "horizontal";
      const style: CSSProperties = {
        ...BASE,
        display: "grid",
        ...(horizontal
          ? { gridTemplateRows: `repeat(${p.crossAxisCount}, 1fr)`, gridAutoFlow: "column", gridAutoColumns: "min-content", columnGap: p.mainAxisSpacing, rowGap: p.crossAxisSpacing }
          : { gridTemplateColumns: `repeat(${p.crossAxisCount}, 1fr)`, columnGap: p.crossAxisSpacing, rowGap: p.mainAxisSpacing }),
        alignContent: "start",
        padding: insets(p.padding),
        overflow: "auto",
        width: fill.w ? "100%" : "fit-content",
        height: fill.h ? "100%" : "auto",
        ...hidden, ...animation,
      };
      const cellRatio = horizontal ? 1 / p.childAspectRatio : p.childAspectRatio;
      return (
        <div key={node.id} {...attrs} style={style}>
          {(p.data ? Array.from({ length: node.children.length > 0 ? p.data.rows.length : 0 }, (_, i) => ({ child: node.children[0], i })) : node.children.map((child) => ({ child, i: -1 }))).map(({ child, i }) => (
            <div key={`${child.id}:${i}`} style={{ aspectRatio: String(cellRatio), display: "flex", minWidth: 0, minHeight: 0, height: horizontal ? "100%" : undefined }}>
              {renderNode(child, childConstraints(node, child, c), p.data && i >= 0 ? { ...ctx, item: dataRow(p.data, i) } : ctx)}
            </div>
          ))}
        </div>
      );
    }

    case "CustomWidget": {
      const def = ctx.customWidgets?.find((w) => w.id === node.props.widgetId);
      if (!def) {
        return (
          <div key={node.id} {...attrs} title="Missing custom widget definition" style={{ ...BASE, ...hidden, ...animation, padding: "6px 8px", border: "1px dashed #e5484d", color: "#e5484d", background: "rgba(229,72,77,.08)", fontFamily: "ui-monospace, monospace", fontSize: 11 }}>
            Missing custom widget
          </div>
        );
      }
      const accent = "#4da3ff";
      const values = def.props.filter((p) => p.type !== "widget");
      const slots = def.props.filter((p) => p.type === "widget");
      return (
        <div
          key={node.id}
          {...attrs}
          title={`Custom widget ${def.name}`}
          style={{ ...BASE, ...hidden, ...animation, display: "flex", flexDirection: "column", gap: 4, padding: 6, minWidth: 96, border: `1px dashed ${accent}`, borderRadius: 6, background: "rgba(124,108,240,.08)", color: ctx.scheme.onSurface, fontFamily: "ui-monospace, monospace", fontSize: 11, width: c.tightW ? "100%" : "fit-content" }}
        >
          <div style={{ color: accent, fontWeight: 600 }}>{def.name}</div>
          {values.map((p) => {
            const value = customNodeValue(node, p);
            return (
              <div key={p.key} style={{ display: "flex", alignItems: "center", gap: 4, opacity: 0.85 }}>
                <span>{p.label ?? p.key}:</span>
                {p.type === "color" && <span style={{ width: 10, height: 10, borderRadius: 2, background: String(value), border: "1px solid rgba(0,0,0,.25)" }} />}
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 160 }}>{String(value)}</span>
              </div>
            );
          })}
          {slots.map((p) => {
            const block = customSlotBlocks(node).find((b) => b.props.slot === p.key);
            const child = block?.children[0];
            return (
              <div key={p.key} {...(block ? common(block) : {})} style={{ display: "flex", flexDirection: "column", gap: 2, padding: 4, border: "1px dashed rgba(124,108,240,.55)", borderRadius: 4, minHeight: 24 }}>
                <span style={{ color: accent, opacity: 0.8 }}>{p.label ?? p.key}</span>
                {child ? renderNode(child, { boundedW: false, boundedH: false }, ctx) : <span style={{ opacity: 0.55 }}>empty · drop a widget here</span>}
              </div>
            );
          })}
        </div>
      );
    }

    case "ComponentInstance":
      // Resolvable instances are expanded before rendering; reaching this means a missing definition.
      return (
        <div
          key={node.id}
          {...attrs}
          title="Missing component definition"
          style={{ ...BASE, ...hidden, ...animation, padding: "6px 8px", border: "1px dashed #e5484d", color: "#e5484d", background: "rgba(229,72,77,.08)", fontFamily: "ui-monospace, monospace", fontSize: 11 }}
        >
          Missing component
        </div>
      );

    case "AsyncBuilder": {
      const statusName = ctx.variables?.find((v) => v.id === node.props.statusVariableId)?.name ?? "status";
      return (
        <div key={node.id} {...attrs} title="Async builder: loading / data / error" style={{ ...BASE, ...hidden, ...animation, display: "grid", gap: 4, padding: 8, minHeight: 72, border: "1px dashed var(--studio-accent)", borderRadius: 6, fontFamily: "ui-monospace, monospace", fontSize: 11 }}>
          <span style={{ color: "var(--studio-accent)", fontWeight: 600 }}>Async builder · {statusName}</span>
          <span style={{ opacity: 0.8 }}>{String(node.props.loadingText)} → {String(node.props.errorText)}</span>
          {node.children[0] && renderNode(node.children[0], { boundedW: false, boundedH: false }, ctx)}
        </div>
      );
    }

    case "Progress":
      return (
        <div key={node.id} {...attrs} title="Circular progress" style={{ ...BASE, ...hidden, ...animation, width: 28, height: 28, borderRadius: "50%", border: `3px solid ${color(node.props.backgroundColor, ctx, ctx.scheme.outlineVariant) ?? "#e5e7eb"}`, borderTopColor: color(node.props.color, ctx, ctx.scheme.primary) ?? "#5B4AF7" }} />
      );
    case "Badge":
      return (
        <span key={node.id} {...attrs} style={{ ...BASE, ...hidden, ...animation, display: "inline-flex", alignItems: "center", padding: "2px 10px", borderRadius: 999, fontSize: 11, fontWeight: 600, color: color(node.props.textColor, ctx, "#fff"), background: color(node.props.color, ctx, ctx.scheme.primary) ?? "#5B4AF7" }}>
          {node.props.label}
        </span>
      );
    case "Chip":
      return (
        <button key={node.id} type="button" {...attrs} style={{ ...BASE, ...hidden, ...animation, display: "inline-flex", padding: "6px 12px", borderRadius: 999, fontSize: 12, border: `1px solid ${node.props.selected ? (color({ hex: "#5B4AF7" }, ctx, "#5B4AF7") ?? "#5B4AF7") : ctx.scheme.outlineVariant}`, background: node.props.selected ? (color({ hex: "#EDE9FE" }, ctx, "#EDE9FE") ?? "#EDE9FE") : "transparent", color: ctx.scheme.onSurface }}>
          {node.props.label}
        </button>
      );
    case "Tooltip":
      return (
        <span key={node.id} {...attrs} title={node.props.message} style={{ ...BASE, ...hidden, ...animation, borderBottom: `1px dotted ${ctx.scheme.outline}`, cursor: "help" }}>
          {node.props.text}
        </span>
      );
    case "ExpansionTile":
      return (
        <details key={node.id} {...attrs} open={node.props.initiallyExpanded} style={{ ...BASE, ...hidden, ...animation, width: "100%", borderBottom: `1px solid ${ctx.scheme.outlineVariant}` }}>
          <summary style={{ padding: "10px 4px", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>{node.props.title}</summary>
          <div style={{ paddingLeft: 8 }}>{node.children.map((child) => renderNode(child, { boundedW: false, boundedH: false }, ctx))}</div>
        </details>
      );
    case "SearchBar":
      return (
        <input key={node.id} {...attrs} aria-label="Search" type="search" placeholder={node.props.hintText} disabled={!node.props.enabled} style={{ ...BASE, ...hidden, ...animation, width: "100%", padding: "10px 14px", borderRadius: 999, border: `1px solid ${ctx.scheme.outlineVariant}`, background: ctx.scheme.surface, color: ctx.scheme.onSurface, fontSize: 13 }} />
      );
    case "PageView":
      return (
        <div key={node.id} {...attrs} style={{ ...BASE, ...hidden, ...animation, width: "100%", height: 120, display: "flex", overflow: "hidden", borderRadius: 12, background: ctx.scheme.surfaceContainerHigh }}>
          {node.children.length ? node.children.map((child) => <div key={child.id} style={{ flex: "0 0 100%" }}>{renderNode(child, { boundedW: false, boundedH: false }, ctx)}</div>) : <div style={{ padding: 8, fontSize: 11, color: ctx.scheme.onSurfaceVariant }}>PageView</div>}
        </div>
      );
    case "TabBar":
      return (
        <div key={node.id} {...attrs} style={{ ...BASE, ...hidden, ...animation, width: "100%", display: "grid", gap: 6 }}>
          <div style={{ display: "flex", gap: 8, fontSize: 11, fontWeight: 600, color: ctx.scheme.onSurfaceVariant }}>{(node.props.tabs as string[]).map((t, i) => <span key={i} style={{ padding: "4px 10px", borderRadius: 999, background: i === 0 ? ctx.scheme.primaryContainer : "transparent", color: i === 0 ? ctx.scheme.onPrimaryContainer : ctx.scheme.onSurfaceVariant }}>{t}</span>)}</div>
          {node.children[0] && renderNode(node.children[0], { boundedW: false, boundedH: false }, ctx)}
        </div>
      );
    case "WebView":
      return (
        <div key={node.id} {...attrs} style={{ ...BASE, ...hidden, ...animation, width: "100%", height: 120, display: "grid", placeItems: "center", background: ctx.scheme.surfaceContainerHigh, borderRadius: 12, fontSize: 11, color: ctx.scheme.onSurfaceVariant }}>
          WebView · {node.props.url}
        </div>
      );
    case "VideoPlayer":
      return (
        <div key={node.id} {...attrs} style={{ ...BASE, ...hidden, ...animation, width: "100%", height: 120, display: "grid", placeItems: "center", background: "#000", color: "#fff", borderRadius: 12, fontSize: 11 }}>
          ▶ {node.props.url}
        </div>
      );
    case "Unsupported":
      return (
        <div
          key={node.id}
          {...attrs}
          title={`Unsupported widget: ${node.originalType}`}
          style={{
            ...BASE,
            ...hidden, ...animation,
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
