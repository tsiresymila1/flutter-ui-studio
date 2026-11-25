"use client";

import { useCallback, useEffect, useMemo, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { MousePointerClick } from "lucide-react";
import { SCREEN_CONSTRAINTS } from "@/core/layout";
import { selectActiveScreen, selectDoc, useEditorStore } from "@/features/editor/store";
import { SAFE_AREA } from "./devices";
import { renderNode } from "./preview/render-node";

const PAD = 72;

const NODE_SELECTOR = "[data-node-id]";

function nodeIdFromTarget(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  return target.closest(NODE_SELECTOR)?.getAttribute("data-node-id") ?? null;
}

/** CSS that paints selection/hover/drop state on the preview without re-rendering it. */
function overlayCss(selected: string | null, hovered: string | null, drop: { nodeId: string; valid: boolean } | null): string {
  const rules: string[] = [];
  const sel = (id: string) => `[data-node-id="${CSS.escape(id)}"]`;
  if (hovered && hovered !== selected) rules.push(`${sel(hovered)}{outline:1px dashed var(--studio-accent);outline-offset:-1px}`);
  if (selected) rules.push(`${sel(selected)}{outline:2px solid var(--studio-accent);outline-offset:-2px}`);
  if (drop) {
    const c = drop.valid ? "var(--studio-ok)" : "var(--studio-danger)";
    rules.push(`${sel(drop.nodeId)}{outline:2px solid ${c};outline-offset:-2px;background-image:linear-gradient(${c}22,${c}22)}`);
  }
  return rules.join("\n");
}

export function Canvas() {
  const doc = useEditorStore(selectDoc);
  const screen = useEditorStore(selectActiveScreen);
  const zoom = useEditorStore((s) => s.zoom);
  const fitRequest = useEditorStore((s) => s.fitRequest);
  const selectedId = useEditorStore((s) => s.selectedNodeId);
  const hoveredId = useEditorStore((s) => s.hoveredNodeId);
  const drop = useEditorStore((s) => s.dropFeedback);
  const select = useEditorStore((s) => s.select);
  const hover = useEditorStore((s) => s.hover);
  const setZoom = useEditorStore((s) => s.setZoom);

  const viewportRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const spaceRef = useRef(false);

  const theme = doc.theme;
  const preview = useMemo(
    () => renderNode(screen.root, SCREEN_CONSTRAINTS, { theme }),
    [screen.root, theme],
  );
  const css = useMemo(() => overlayCss(selectedId, hoveredId, drop), [selectedId, hoveredId, drop]);

  /* Fit to viewport on request / device change. */
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const frame = requestAnimationFrame(() => {
      const z = Math.min(1, (el.clientWidth - PAD * 2) / screen.width, (el.clientHeight - PAD * 2) / screen.height);
      setZoom(Number.isFinite(z) && z > 0 ? z : 1);
      el.scrollTo({ left: 0, top: 0 });
    });
    return () => cancelAnimationFrame(frame);
  }, [fitRequest, screen.width, screen.height, setZoom]);

  /* Ctrl/Cmd + wheel zooms (needs a non-passive listener). */
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const current = useEditorStore.getState().zoom;
      setZoom(current * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setZoom]);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const el = viewportRef.current;
      if (!el) return;
      const wantsPan = e.button === 1 || (e.button === 0 && spaceRef.current);
      if (wantsPan) {
        e.preventDefault();
        panRef.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
        el.setPointerCapture(e.pointerId);
        el.style.cursor = "grabbing";
        return;
      }
      if (e.button !== 0) return;
      select(nodeIdFromTarget(e.target));
    },
    [select],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const el = viewportRef.current;
      const pan = panRef.current;
      if (el && pan) {
        el.scrollLeft = pan.left - (e.clientX - pan.x);
        el.scrollTop = pan.top - (e.clientY - pan.y);
        return;
      }
      const id = nodeIdFromTarget(e.target);
      if (id !== useEditorStore.getState().hoveredNodeId) hover(id);
    },
    [hover],
  );

  const endPan = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const el = viewportRef.current;
    if (!el || !panRef.current) return;
    panRef.current = null;
    el.style.cursor = spaceRef.current ? "grab" : "";
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
  }, []);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === " " && e.target === e.currentTarget) {
      e.preventDefault();
      spaceRef.current = true;
      if (viewportRef.current) viewportRef.current.style.cursor = "grab";
    }
  };
  const onKeyUp = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === " ") {
      spaceRef.current = false;
      if (viewportRef.current && !panRef.current) viewportRef.current.style.cursor = "";
    }
  };

  const empty = screen.root.children.length === 0;

  return (
    <div
      ref={viewportRef}
      role="application"
      aria-label={`Canvas for screen ${screen.name}. Use the Layers panel for keyboard selection.`}
      tabIndex={0}
      className="studio-canvas-bg relative h-full w-full overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--studio-accent)]"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPan}
      onPointerCancel={endPan}
      onPointerLeave={() => hover(null)}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      data-testid="canvas-viewport"
    >
      <style>{css}</style>
      <div className="grid min-h-full min-w-full place-items-center">
        <div style={{ position: "relative", width: screen.width * zoom + PAD * 2, height: screen.height * zoom + PAD * 2 }}>
          <div
            data-testid="device-frame"
            style={{
              position: "absolute",
              left: PAD,
              top: PAD,
              width: screen.width,
              height: screen.height,
              transform: `scale(${zoom})`,
              transformOrigin: "0 0",
              borderRadius: 40,
              background: "#FFFFFF",
              boxShadow: "0 0 0 9px #050507, 0 0 0 10px #3a3d46, 0 24px 80px rgba(0,0,0,.55)",
              overflow: "hidden",
            }}
          >
            <div aria-hidden style={{ position: "absolute", top: 0, left: 0, right: 0, height: SAFE_AREA.top, display: "flex", alignItems: "flex-end", justifyContent: "space-between", padding: "0 28px 6px", fontSize: 13, fontWeight: 600, color: "#1C1B1F", fontFamily: "system-ui", pointerEvents: "none" }}>
              <span>9:41</span>
              <span style={{ letterSpacing: 2 }}>●●● ▮</span>
            </div>
            <div
              data-testid="screen-content"
              style={{ position: "absolute", top: SAFE_AREA.top, bottom: SAFE_AREA.bottom, left: 0, right: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}
            >
              {preview}
            </div>
            <div aria-hidden style={{ position: "absolute", bottom: 8, left: "50%", width: 120, height: 4, marginLeft: -60, borderRadius: 2, background: "#1C1B1F", opacity: 0.35, pointerEvents: "none" }} />
            {empty && (
              <div aria-hidden style={{ position: "absolute", top: SAFE_AREA.top, bottom: SAFE_AREA.bottom, left: 0, right: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
                <div style={{ textAlign: "center", color: "#79747E", fontFamily: "system-ui", fontSize: 13, maxWidth: 220, lineHeight: 1.5 }}>
                  <MousePointerClick style={{ margin: "0 auto 8px" }} size={22} />
                  Drag a widget from the library onto this screen, or press <b>Add</b> next to a widget.
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-[var(--studio-panel)]/90 px-2 py-1 text-[11px] text-[var(--studio-muted)]">
        {screen.name} · {screen.width}×{screen.height} · {Math.round(zoom * 100)}% · Ctrl/⌘+scroll zoom · Space+drag pan
      </div>
    </div>
  );
}

