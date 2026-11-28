import type { CSSProperties, ReactNode } from "react";
import { APP_BAR_HEIGHT, NAV_BAR_HEIGHT, applySurfaceTint, hexToCss, resolveColorHex, resolveTextStyle, tabBarHeight, type ColorValue, type ScaffoldConfig, type ThemeDefinition } from "@/core/document";
import type { MaterialScheme } from "@/core/theme";
import { SAFE_AREA } from "./devices";
import { PREVIEW_ICONS } from "./preview/icons";

type Props = {
  scaffold: ScaffoldConfig;
  scheme: MaterialScheme;
  theme: ThemeDefinition;
  /** Later screens get a back arrow, like a pushed route. */
  canPop: boolean;
};

const FONT = "Roboto, system-ui, sans-serif";

/** App bar, bottom navigation and floating action button painted around the screen content (canvas approximation of Scaffold). */
export function ScaffoldChrome({ scaffold, scheme, theme, canPop }: Props) {
  const css = (c: ColorValue | undefined, fallback: string): string => {
    const hex = resolveColorHex(c, theme, scheme);
    return hex ? hexToCss(hex) : fallback;
  };
  const Icon = (name: string, size = 24, style?: CSSProperties) => {
    const Cmp = PREVIEW_ICONS[name as keyof typeof PREVIEW_ICONS];
    return Cmp ? <Cmp size={size} aria-hidden style={style} /> : null;
  };

  /** CSS of a title `Text`: theme style first, explicit fields on top; `color` falls back to the bar's foreground. */
  const titleCss = (style: Parameters<typeof resolveTextStyle>[0], fallbackSize: number, fallbackColor: string): CSSProperties => {
    const s = resolveTextStyle(style, theme);
    return {
      fontSize: s.fontSize ?? fallbackSize,
      fontWeight: s.fontWeight ?? 400,
      fontStyle: s.fontStyle ?? "normal",
      color: s.color ? css(s.color, fallbackColor) : fallbackColor,
      fontFamily: s.fontFamily ? `${s.fontFamily}, ${FONT}` : undefined,
      letterSpacing: s.letterSpacing,
      textDecoration: s.decoration === "lineThrough" ? "line-through" : s.decoration,
    };
  };
  /** Conditional chrome gets the same dotted outline as conditional widgets (see Canvas). */
  const cond = (v: unknown): { "data-conditional"?: "true" } => (v ? { "data-conditional": "true" } : {});
  const { appBar, bottomNav, bottomAppBar, customBottomBar, fab, drawer, endDrawer } = scaffold;
  const hasBottomBar = Boolean(bottomNav || bottomAppBar || customBottomBar);
  const navBottom = hasBottomBar ? NAV_BAR_HEIGHT + SAFE_AREA.bottom : SAFE_AREA.bottom;
  const docked = Boolean(fab?.location.endsWith("Docked") && bottomAppBar);
  const parts: ReactNode[] = [];

  if (appBar) {
    const fg = css(appBar.foregroundColor, scheme.onSurface);
    const tabsHeight = appBar.tabs ? tabBarHeight(appBar.tabs) : 0;
    // A raised app bar (elevation > 0) gets Material 3's surface tint (the primary color blended in); it casts no shadow.
    const barBase = resolveColorHex(appBar.backgroundColor, theme, scheme) ?? scheme.surface;
    const barBackground = hexToCss(applySurfaceTint(barBase, scheme.primary, appBar.elevation ?? 0));
    // Flutter shows the menu button for a drawer (or the back arrow on a pushed route) only while `automaticallyImplyLeading` is on.
    const leading = !appBar.automaticallyImplyLeading ? null : drawer ? "menu" : canPop ? "arrow_back" : null;
    parts.push(
      <div
        key="appbar"
        data-testid="scaffold-appbar"
        {...cond(appBar.visibleWhen)}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: SAFE_AREA.top + APP_BAR_HEIGHT + tabsHeight,
          background: barBackground,
          color: fg,
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          fontFamily: FONT,
        }}
      >
        <div style={{ height: APP_BAR_HEIGHT, width: "100%", display: "flex", alignItems: "center", padding: "0 4px", gap: 4, flexShrink: 0 }}>
          <span {...cond(appBar.leadingVisibleWhen ?? drawer?.visibleWhen)} style={{ width: 48, height: 48, display: "grid", placeItems: "center", flexShrink: 0 }}>{leading && Icon(leading)}</span>
          <span {...cond(appBar.titleVisibleWhen)} style={{ flex: 1, textAlign: appBar.centerTitle ? "center" : "left", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", ...titleCss(appBar.titleStyle, 22, fg) }}>{appBar.title}</span>
          <span style={{ display: "flex", flexShrink: 0, minWidth: appBar.centerTitle ? 48 : undefined }}>
            {appBar.actions.map((a, i) => (
              <span key={i} title={a.tooltip} {...cond(a.visibleWhen)} style={{ width: 48, height: 48, display: "grid", placeItems: "center", color: a.color ? css(a.color, fg) : undefined }}>
                {Icon(a.icon, a.size ?? 24)}
              </span>
            ))}
            {endDrawer && (
              <span {...cond(endDrawer.visibleWhen)} style={{ width: 48, height: 48, display: "grid", placeItems: "center" }} title="End drawer">
                {Icon("menu")}
              </span>
            )}
          </span>
        </div>
        {appBar.tabs && (
          <div style={{ height: tabsHeight, display: "flex", flexShrink: 0, position: "relative" }}>
            {/* Material 3 TabBar: a 1px divider under the tabs. */}
            <span aria-hidden style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 1, background: scheme.outlineVariant }} />
            {appBar.tabs.map((tab, i) => (
              <div
                key={i}
                {...cond(tab.visibleWhen)}
                style={{
                  flex: appBar.tabsScrollable ? "0 0 auto" : 1,
                  minWidth: appBar.tabsScrollable ? 90 : undefined,
                  padding: "0 16px",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 2,
                  fontSize: 14,
                  fontWeight: 500,
                  // Selected tab: primary label and a 2px primary indicator; the others use onSurfaceVariant.
                  color: i === 0 ? scheme.primary : scheme.onSurfaceVariant,
                  borderBottom: i === 0 ? `2px solid ${scheme.primary}` : "2px solid transparent",
                }}
              >
                {tab.icon && Icon(tab.icon, 18)}
                <span>{tab.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>,
    );
  }

  if (bottomAppBar) {
    parts.push(
      <div
        key="bottomappbar"
        data-testid="scaffold-bottomappbar"
        {...cond(bottomAppBar.visibleWhen)}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: NAV_BAR_HEIGHT + SAFE_AREA.bottom,
          background: css(bottomAppBar.backgroundColor, scheme.surfaceContainer),
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-around",
          paddingTop: 12,
          color: scheme.onSurfaceVariant,
          fontFamily: FONT,
        }}
      >
        {bottomAppBar.items.map((item, i) => (
          <span key={i} title={item.tooltip} {...cond(item.visibleWhen)} style={{ width: 48, height: 48, display: "grid", placeItems: "center", color: item.iconColor ? css(item.iconColor, "currentColor") : undefined }}>
            {Icon(item.icon)}
          </span>
        ))}
      </div>,
    );
  }

  if (customBottomBar) {
    parts.push(
      <div
        key="custombottombar"
        data-testid="scaffold-custombottombar"
        title={`Custom bottom bar: ${customBottomBar.widgetId || "no widget chosen"}`}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: NAV_BAR_HEIGHT + SAFE_AREA.bottom,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 2,
          borderTop: `1px dashed ${scheme.primary}`,
          background: "rgba(124,108,240,.08)",
          color: scheme.primary,
          fontFamily: FONT,
          fontSize: 11,
        }}
      >
        <span style={{ fontWeight: 600 }}>Custom bottom bar</span>
        <span style={{ opacity: 0.75, overflow: "hidden", textOverflow: "ellipsis", maxWidth: "90%" }}>{customBottomBar.widgetId || "choose a widget in the inspector"}</span>
      </div>,
    );
  }

  if (bottomNav) {
    parts.push(
      <div
        key="nav"
        data-testid="scaffold-bottomnav"
        {...cond(bottomNav.visibleWhen)}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: NAV_BAR_HEIGHT + SAFE_AREA.bottom,
          background: css(bottomNav.backgroundColor, scheme.surfaceContainer),
          display: "flex",
          alignItems: "flex-start",
          fontFamily: FONT,
        }}
      >
        {bottomNav.items.map((item, i) => {
          const selected = i === bottomNav.selectedIndex;
          return (
            <div key={i} {...cond(item.visibleWhen)} style={{ flex: 1, height: NAV_BAR_HEIGHT, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4 }}>
              <span
                style={{
                  width: 64,
                  height: 32,
                  borderRadius: 16,
                  display: "grid",
                  placeItems: "center",
                  background: selected ? scheme.secondaryContainer : "transparent",
                  color: selected ? scheme.onSecondaryContainer : scheme.onSurfaceVariant,
                }}
              >
                {Icon(selected && item.selectedIcon ? item.selectedIcon : item.icon, item.iconSize ?? 24, item.iconColor ? { color: css(item.iconColor, "currentColor") } : undefined)}
              </span>
              <span style={{ fontSize: 12, fontWeight: 500, color: selected ? scheme.onSurface : scheme.onSurfaceVariant }}>{item.label}</span>
            </div>
          );
        })}
      </div>,
    );
  }

  if (fab) {
    const bg = css(fab.backgroundColor, scheme.primaryContainer);
    const fg = css(fab.foregroundColor, scheme.onPrimaryContainer);
    parts.push(
      <div
        key="fab"
        data-testid="scaffold-fab"
        {...cond(fab.visibleWhen)}
        style={{
          position: "absolute",
          bottom: docked ? navBottom - 28 : navBottom + 16,
          ...(fab.location.startsWith("center") ? { left: "50%", transform: "translateX(-50%)" } : { right: 16 }),
          height: 56,
          minWidth: 56,
          padding: fab.label ? "0 20px 0 16px" : 0,
          borderRadius: 16,
          background: bg,
          color: fg,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          fontFamily: FONT,
          fontSize: 14,
          fontWeight: 500,
          boxShadow: "0 3px 8px rgba(0,0,0,.3)",
        }}
      >
        {Icon(fab.icon, fab.iconSize ?? 24)}
        {fab.label && <span>{fab.label}</span>}
      </div>,
    );
  }

  return <>{parts}</>;
}
