import type { CSSProperties } from "react";
import { ICON_NAMES, type IconName } from "@/core/document";

/** Props the canvas passes to an icon (same names the old outline icons took, so call sites stay as they are). */
export type PreviewIconProps = { size?: number; color?: string; strokeWidth?: number; "aria-hidden"?: boolean; style?: CSSProperties };
export type PreviewIcon = (props: PreviewIconProps) => React.ReactElement;

/**
 * The real Material icon glyph (the `Material Icons` font, the same one Flutter's `Icons.<name>` draws), so the canvas shows
 * the filled icons Flutter does. The font is bundled (`material-icons` package, imported in the root layout).
 */
function materialIcon(name: IconName): PreviewIcon {
  const Icon: PreviewIcon = ({ size = 24, color, style, ...rest }) => (
    <span
      className="material-icons"
      aria-hidden={rest["aria-hidden"] ?? true}
      style={{ fontSize: size, width: size, height: size, lineHeight: `${size}px`, color, flexShrink: 0, userSelect: "none", ...style }}
    >
      {name}
    </span>
  );
  return Icon;
}

export const PREVIEW_ICONS = Object.fromEntries(ICON_NAMES.map((name) => [name, materialIcon(name)])) as Record<IconName, PreviewIcon>;
