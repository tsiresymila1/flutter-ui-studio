"use client";

import type { CSSProperties, ReactNode } from "react";
import { SAFE_AREA, matchDevice } from "./devices";

/** How a phone looks: body (bezel, edges, hardware buttons), screen cut-out, status bar and bottom bar. */
export type SkinId = "iphone-island" | "iphone-home" | "android-punch";

type Button = { side: "left" | "right"; top: number; height: number };
type Skin = {
  id: SkinId;
  /** Corner radius of the screen itself. */
  screenRadius: number;
  /** Body extent beyond the screen (device bezel). */
  bezel: { top: number; side: number; bottom: number };
  bodyRadius: number;
  /** Body colors: frame edge, face (the glass bezel around the screen). */
  edge: string;
  edgeHi: string;
  buttons: Button[];
  /** Time position: iOS shows it left of the island, Android left-aligned. */
  statusPadding: number;
};

const SKINS: Record<SkinId, Skin> = {
  "iphone-island": {
    id: "iphone-island",
    screenRadius: 55,
    bezel: { top: 12, side: 12, bottom: 12 },
    bodyRadius: 67,
    edge: "#5b5d63",
    edgeHi: "#9a9ca3",
    // Action button, volume up/down on the left, side button on the right.
    buttons: [
      { side: "left", top: 118, height: 30 },
      { side: "left", top: 176, height: 58 },
      { side: "left", top: 246, height: 58 },
      { side: "right", top: 206, height: 92 },
    ],
    statusPadding: 38,
  },
  "iphone-home": {
    id: "iphone-home",
    screenRadius: 4,
    bezel: { top: 64, side: 14, bottom: 74 },
    bodyRadius: 52,
    edge: "#4a4a4f",
    edgeHi: "#8e8e93",
    buttons: [
      { side: "left", top: 96, height: 24 },
      { side: "left", top: 148, height: 44 },
      { side: "left", top: 204, height: 44 },
      { side: "right", top: 150, height: 66 },
    ],
    statusPadding: 14,
  },
  "android-punch": {
    id: "android-punch",
    screenRadius: 34,
    bezel: { top: 9, side: 9, bottom: 9 },
    bodyRadius: 43,
    edge: "#3b3f45",
    edgeHi: "#7d828b",
    buttons: [
      { side: "right", top: 170, height: 52 },
      { side: "right", top: 250, height: 96 },
    ],
    statusPadding: 26,
  },
};

const SKIN_BY_DEVICE: Record<string, SkinId> = {
  "iphone-15": "iphone-island",
  "iphone-se": "iphone-home",
  "pixel-8": "android-punch",
  "galaxy-s": "android-punch",
  compact: "iphone-home",
};

export function skinFor(width: number, height: number): Skin {
  return SKINS[SKIN_BY_DEVICE[matchDevice(width, height)] ?? "android-punch"];
}

/** The hardware behind the screen: titanium/aluminium frame, glass bezel and side buttons. */
export function DeviceBody({
  skin,
  width,
  height,
}: {
  skin: Skin;
  width: number;
  height: number;
}) {
  const { bezel } = skin;
  const body: CSSProperties = {
    position: "absolute",
    left: -bezel.side,
    top: -bezel.top,
    width: width + bezel.side * 2,
    height: height + bezel.top + bezel.bottom,
    borderRadius: skin.bodyRadius,
    background: "#000",
    // Frame edge (lit from the top), a dark glass lip, then the drop shadow.
    boxShadow: [
      `inset 0 0 0 2px ${skin.edge}`,
      `inset 0 1px 0 2px ${skin.edgeHi}`,
      "inset 0 0 0 4px #0a0a0c",
      `0 0 0 1px ${skin.edge}`,
      "0 30px 70px rgba(0,0,0,.55)",
      "0 8px 20px rgba(0,0,0,.35)",
    ].join(", "),
    pointerEvents: "none",
  };
  return (
    <div aria-hidden data-testid="device-body" data-skin={skin.id} style={body}>
      {skin.buttons.map((b, i) => (
        <span
          key={i}
          style={{
            position: "absolute",
            top: b.top,
            height: b.height,
            width: 4,
            [b.side]: -4,
            borderRadius: b.side === "left" ? "3px 0 0 3px" : "0 3px 3px 0",
            background: `linear-gradient(${b.side === "left" ? 90 : 270}deg, ${skin.edge}, ${skin.edgeHi})`,
          }}
        />
      ))}
      {skin.id === "iphone-home" && (
        <HomeButtonBezel top={bezel.top} bottom={bezel.bottom} />
      )}
    </div>
  );
}

/** iPhone SE: earpiece + camera above the screen, the round Home button below. */
function HomeButtonBezel({ top, bottom }: { top: number; bottom: number }) {
  return (
    <>
      <span
        style={{
          position: "absolute",
          top: top / 2 - 3,
          left: "50%",
          width: 56,
          height: 6,
          marginLeft: -28,
          borderRadius: 3,
          background: "#26262a",
          boxShadow: "inset 0 1px 1px #000",
        }}
      />
      <span
        style={{
          position: "absolute",
          top: top / 2 - 4,
          left: "50%",
          width: 8,
          height: 8,
          marginLeft: 44,
          borderRadius: 4,
          background: "#15151a",
          boxShadow: "inset 0 0 0 1px #2c2c33",
        }}
      />
      <span
        style={{
          position: "absolute",
          bottom: bottom / 2 - 24,
          left: "50%",
          width: 48,
          height: 48,
          marginLeft: -24,
          borderRadius: 24,
          background: "#0a0a0c",
          boxShadow: `inset 0 0 0 2px #2a2a2f, 0 0 0 1px #1a1a1d`,
        }}
      />
      <span
        style={{
          position: "absolute",
          bottom: bottom / 2 - 8,
          left: "50%",
          width: 16,
          height: 16,
          marginLeft: -8,
          borderRadius: 4,
          border: "1.5px solid #3a3a40",
        }}
      />
    </>
  );
}

/** Screen-level parts drawn above the app: camera cut-out, status bar and the bottom bar/indicator. */
export function DeviceOverlay({
  skin,
  color,
  background,
  time = "9:41",
}: {
  skin: Skin;
  color: string;
  /** Status bar fill (Android `statusBarColor`). */
  background?: string;
  time?: string;
}) {
  const ios = skin.id !== "android-punch";
  return (
    <div
      aria-hidden
      data-testid="device-overlay"
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        borderRadius: skin.screenRadius,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: SAFE_AREA.top,
          background,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: `${skin.id === "iphone-island" ? 14 : skin.id === "iphone-home" ? 0 : 2}px ${skin.statusPadding}px 0`,
          color,
          fontFamily:
            '-apple-system, "SF Pro Text", Roboto, system-ui, sans-serif',
          fontSize: ios ? 15 : 13,
          fontWeight: ios ? 600 : 500,
          letterSpacing: ios ? -0.2 : 0,
        }}
      >
        <span>{time}</span>
        <StatusIcons color={color} />
      </div>
      {skin.id === "iphone-island" && (
        <span
          style={{
            position: "absolute",
            top: 11,
            left: "50%",
            width: 126,
            height: 37,
            marginLeft: -63,
            borderRadius: 20,
            background: "#000",
          }}
        />
      )}
      {skin.id === "android-punch" && (
        <span
          style={{
            position: "absolute",
            top: 12,
            left: "50%",
            width: 13,
            height: 13,
            marginLeft: -6.5,
            borderRadius: 7,
            background: "#000",
            boxShadow: "0 0 0 2px #0c0c0e",
          }}
        />
      )}
      {skin.id === "iphone-island" && (
        <Pill width={138} height={5} color={color} bottom={8} />
      )}
      {skin.id === "android-punch" && (
        <Pill width={108} height={4} color={color} bottom={8} />
      )}
    </div>
  );
}

const Pill = ({
  width,
  height,
  color,
  bottom,
}: {
  width: number;
  height: number;
  color: string;
  bottom: number;
}): ReactNode => (
  <span
    style={{
      position: "absolute",
      bottom,
      left: "50%",
      width,
      height,
      marginLeft: -width / 2,
      borderRadius: height,
      background: color,
      opacity: 0.9,
    }}
  />
);

/** Cellular bars, Wi-Fi fan and battery: drawn, not typed, so they stay sharp at any zoom. */
function StatusIcons({ color }: { color: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <svg width="18" height="12" viewBox="0 0 18 12" fill={color}>
        <rect x="0" y="8" width="3" height="4" rx="0.8" />
        <rect x="5" y="5.5" width="3" height="6.5" rx="0.8" />
        <rect x="10" y="3" width="3" height="9" rx="0.8" />
        <rect x="15" y="0" width="3" height="12" rx="0.8" />
      </svg>
      <svg width="17" height="12" viewBox="0 0 17 12" fill={color}>
        <path d="M8.5 2.4c2.3 0 4.4.9 6 2.4l1.2-1.3A10.4 10.4 0 0 0 8.5.6C5.6.6 3 1.7 1.1 3.5l1.2 1.3a8.6 8.6 0 0 1 6.2-2.4Z" />
        <path d="M8.5 6.1c1.3 0 2.5.5 3.5 1.3l1.2-1.3a7 7 0 0 0-9.4 0l1.2 1.3c1-.8 2.2-1.3 3.5-1.3Z" />
        <path d="M8.5 9.6c.6 0 1.2.2 1.6.6L8.5 12 6.9 10.2c.4-.4 1-.6 1.6-.6Z" />
      </svg>
      <svg width="27" height="13" viewBox="0 0 27 13" fill="none">
        <rect
          x="0.5"
          y="0.5"
          width="23"
          height="12"
          rx="3.5"
          stroke={color}
          opacity="0.4"
        />
        <rect x="2" y="2" width="20" height="9" rx="2.2" fill={color} />
        <path
          d="M25 4.5v4c.8-.3 1.5-1.1 1.5-2s-.7-1.7-1.5-2Z"
          fill={color}
          opacity="0.45"
        />
      </svg>
    </span>
  );
}
