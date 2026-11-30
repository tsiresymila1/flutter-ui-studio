"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { ArrowLeft, Component, MousePointerClick } from "lucide-react";
import {
  applyScaffoldConditions,
  evaluateCondition,
  expandInstances,
  hexToCss,
  routeParams,
  locateNodeInProject,
  resolveColorHex,
  safeInsets,
  scaffoldInsets,
} from "@/core/document";
import { COMPONENT_CONSTRAINTS, SCREEN_CONSTRAINTS } from "@/core/layout";
import {
  selectDoc,
  useActiveRoot,
  useEditorStore,
} from "@/features/editor/store";
import { useSubjectDrag } from "@/features/widget-library/drag-source";
import { useCanvasScheme } from "./useScheme";
import { ScaffoldChrome } from "./ScaffoldChrome";
import { DeviceBody, DeviceOverlay, skinFor } from "./DeviceSkin";
import { useAssetUrls } from "./useAssetUrls";
import { breakpointForWidth } from "@/core/document/responsive";
import { renderNode } from "./preview/render-node";
import { applyPropRules, previewEnv } from "./preview/conditions";

/** Room around the screen for the phone body (the iPhone SE bezel is the tallest) and its side buttons. */
const PAD = 96;

const NODE_SELECTOR = "[data-node-id]";

function nodeIdFromTarget(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  return target.closest(NODE_SELECTOR)?.getAttribute("data-node-id") ?? null;
}

/** CSS that paints selection/hover/drop state on the preview without re-rendering it. */
function overlayCss(
  selected: string | null,
  hovered: string | null,
  drop: { nodeId: string; valid: boolean } | null,
  slots: readonly string[],
): string {
  // Widgets with a visibility condition or prop rules carry a faint dotted outline so they are easy to spot.
  const rules: string[] = [`[data-conditional="true"]{outline:1px dotted color-mix(in srgb, var(--studio-accent) 70%, transparent);outline-offset:-1px}`];
  // Nodes inside a component instance all carry the instance id; only the outermost element is highlighted.
  const sel = (id: string) => {
    const one = `[data-node-id="${CSS.escape(id)}"]`;
    return `${one}:not(${one} ${one})`;
  };
  // The component's content slot (where instances put their own widgets) is outlined while editing the component.
  for (const slot of slots)
    rules.push(
      `[data-node-id="${CSS.escape(slot)}"]{outline:1.5px dashed var(--studio-ok);outline-offset:-4px}`,
    );
  if (hovered && hovered !== selected)
    rules.push(
      `${sel(hovered)}{outline:1px dashed var(--studio-accent);outline-offset:-1px}`,
    );
  if (selected)
    rules.push(
      `${sel(selected)}{outline:2px solid var(--studio-accent);outline-offset:-2px}`,
    );
  if (drop) {
    const c = drop.valid ? "var(--studio-ok)" : "var(--studio-danger)";
    rules.push(
      `${sel(drop.nodeId)}{outline:2px solid ${c};outline-offset:-2px;background-image:linear-gradient(${c}22,${c}22)}`,
    );
  }
  return rules.join("\n");
}

export function Canvas() {
  const doc = useEditorStore(selectDoc);
  const active = useActiveRoot();
  const setActiveComponent = useEditorStore((s) => s.setActiveComponent);
  const zoom = useEditorStore((s) => s.zoom);
  const fitRequest = useEditorStore((s) => s.fitRequest);
  const selectedId = useEditorStore((s) => s.selectedNodeId);
  const hoveredId = useEditorStore((s) => s.hoveredNodeId);
  const drop = useEditorStore((s) => s.dropFeedback);
  const select = useEditorStore((s) => s.select);
  const hover = useEditorStore((s) => s.hover);
  const setZoom = useEditorStore((s) => s.setZoom);
  const previewConditions = useEditorStore((s) => s.previewConditions);

  const viewportRef = useRef<HTMLDivElement>(null);
  const spaceRef = useRef(false);
  /* Dragging a widget on the canvas moves it; screen roots, locked widgets and Space+drag panning never start a move. */
  const drag = useSubjectDrag("canvas-node", (target) => {
    const id = nodeIdFromTarget(target);
    if (!id || spaceRef.current) return null;
    const loc = locateNodeInProject(
      useEditorStore.getState().history.present,
      id,
    );
    return loc?.parent && !loc.node.editor?.locked
      ? { kind: "node", nodeId: id }
      : null;
  });
  const panRef = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);

  const theme = doc.theme;
  const components = doc.components;
  const isComponent = active.kind === "component";
  const scheme = useCanvasScheme(theme);
  const assetUrls = useAssetUrls(doc.id, doc.assets);
  /* `{{id}}` of a route like /product/:id shows as ‹id› on the canvas (the value only exists at run time). */
  const routeItem = useMemo(
    () =>
      active.route
        ? Object.fromEntries(
            routeParams(active.route).map((p) => [p, `‹${p}›`]),
          )
        : undefined,
    [active.route],
  );
  const declaredScaffold = !isComponent ? active.scaffold : undefined;
  // Conditional chrome: parts and items whose condition fails (variables at their initial values) are left out, and the content area follows.
  const scaffold = useMemo(
    () => (declaredScaffold && previewConditions ? applyScaffoldConditions(declaredScaffold, (c) => evaluateCondition(c, previewEnv(doc.state?.variables ?? []))) : declaredScaffold),
    [declaredScaffold, previewConditions, doc.state?.variables],
  );
  const chrome = scaffoldInsets(scaffold);
  const safe = safeInsets(scaffold);
  const statusBar = scaffold?.statusBar;
  const statusColor = statusBar?.icons === "light" ? "#FFFFFF" : statusBar?.icons === "dark" ? "#000000" : scheme.onSurface;
  const statusBackground = useMemo(() => {
    const hex = resolveColorHex(statusBar?.color, theme, scheme);
    return hex ? hexToCss(hex) : undefined;
  }, [statusBar?.color, theme, scheme]);
  const pageBackground = useMemo(() => {
    const hex = resolveColorHex(scaffold?.backgroundColor, theme, scheme);
    return hex ? hexToCss(hex) : scheme.surface;
  }, [scaffold?.backgroundColor, theme, scheme]);
  const breakpoint = breakpointForWidth(active.width ?? 393);
  const preview = useMemo(
    () =>
      renderNode(
        expandInstances({ components }, active.root, 0, previewConditions ? (n) => applyPropRules(n, doc.state?.variables ?? []) : undefined),
        isComponent ? COMPONENT_CONSTRAINTS : SCREEN_CONSTRAINTS,
        {
          theme,
          scheme,
          assetUrls,
          assets: doc.assets,
          item: routeItem,
          variables: doc.state?.variables,
          customWidgets: doc.customWidgets,
          conditions: previewConditions,
          breakpoint,
        },
      ),
    [
      active.root,
      components,
      isComponent,
      theme,
      scheme,
      assetUrls,
      doc.assets,
      routeItem,
      doc.state?.variables,
      doc.customWidgets,
      previewConditions,
      breakpoint,
    ],
  );

  /* Components are as tall as their content: measure it so the scroll area and fit-to-screen know the height. */
  const frameRef = useRef<HTMLDivElement>(null);
  const [measuredHeight, setMeasuredHeight] = useState(240);
  useEffect(() => {
    const el = frameRef.current;
    if (!el || !isComponent) return;
    const observer = new ResizeObserver(() =>
      setMeasuredHeight(Math.max(120, Math.round(el.offsetHeight))),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isComponent, active.id]);
  const skin = skinFor(active.width, active.height ?? 0);
  const frameWidth = active.width;
  const frameHeight = active.height ?? measuredHeight;
  const css = useMemo(
    () =>
      overlayCss(
        selectedId,
        hoveredId,
        drop,
        isComponent
          ? [
              ...(active.slotNodeId ? [active.slotNodeId] : []),
              ...(active.slots ?? []).map((s) => s.nodeId),
            ]
          : [],
      ),
    [selectedId, hoveredId, drop, isComponent, active.slotNodeId, active.slots],
  );

  /* Fit to viewport on request / device change. */
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const frame = requestAnimationFrame(() => {
      const h = active.height ?? 480;
      const z = Math.min(
        1,
        (el.clientWidth - PAD * 2) / active.width,
        (el.clientHeight - PAD * 2) / h,
      );
      setZoom(Number.isFinite(z) && z > 0 ? z : 1);
      el.scrollTo({ left: 0, top: 0 });
    });
    return () => cancelAnimationFrame(frame);
  }, [fitRequest, active.width, active.height, setZoom]);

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
        panRef.current = {
          x: e.clientX,
          y: e.clientY,
          left: el.scrollLeft,
          top: el.scrollTop,
        };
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
    if (el.hasPointerCapture(e.pointerId))
      el.releasePointerCapture(e.pointerId);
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
      if (viewportRef.current && !panRef.current)
        viewportRef.current.style.cursor = "";
    }
  };

  const empty = active.root.children.length === 0;

  return (
    <div
      ref={viewportRef}
      role="application"
      aria-label={`Canvas for ${active.kind} ${active.name}. Use the Layers panel for keyboard selection.`}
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
      {isComponent && (
        <div
          className="sticky left-0 top-0 z-10 flex w-fit items-center gap-2 rounded-br-md border-b border-r border-[var(--studio-border)] bg-[var(--studio-panel)] px-2.5 py-1.5 text-xs"
          data-testid="component-banner"
        >
          <Component
            size={14}
            className="text-[var(--studio-accent)]"
            aria-hidden
          />
          <span>
            Editing component <b>{active.name}</b>
          </span>
          <button
            type="button"
            className="studio-btn studio-btn-border h-6"
            onClick={() => setActiveComponent(null)}
          >
            <ArrowLeft size={12} aria-hidden /> Back to screen
          </button>
        </div>
      )}
      <div className="grid min-h-full min-w-full place-items-center">
        <div
          style={{
            position: "relative",
            width: frameWidth * zoom + PAD * 2,
            height: frameHeight * zoom + PAD * 2,
          }}
        >
          {isComponent ? (
            <div
              ref={frameRef}
              data-testid="component-frame"
              style={{
                position: "absolute",
                left: PAD,
                top: PAD,
                width: frameWidth,
                minHeight: 120,
                transform: `scale(${zoom})`,
                transformOrigin: "0 0",
                background: scheme.surface,
                outline: "1px dashed #4da3ff",
                outlineOffset: 6,
                display: "flex",
                flexDirection: "column",
              }}
            >
              <div
                {...drag}
                data-testid="screen-content"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  userSelect: "none",
                  touchAction: "none",
                }}
              >
                {preview}
              </div>
              {empty && (
                <div
                  aria-hidden
                  style={{
                    padding: 24,
                    textAlign: "center",
                    color: "#79747E",
                    fontFamily: "system-ui",
                    fontSize: 13,
                  }}
                >
                  This component is empty. Add widgets from the library.
                </div>
              )}
            </div>
          ) : (
            <div
              style={{
                position: "absolute",
                left: PAD,
                top: PAD,
                width: frameWidth,
                height: frameHeight,
                transform: `scale(${zoom})`,
                transformOrigin: "0 0",
              }}
            >
              <DeviceBody skin={skin} width={frameWidth} height={frameHeight} />
              <div
                data-testid="device-frame"
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: skin.screenRadius,
                  background: pageBackground,
                  overflow: "hidden",
                }}
              >
                {scaffold && (
                  <ScaffoldChrome
                    scaffold={scaffold}
                    scheme={scheme}
                    theme={theme}
                    canPop={(active.screenIndex ?? 0) > 0}
                  />
                )}
                <div
                  {...drag}
                  data-testid="screen-content"
                  style={{
                    position: "absolute",
                    top: safe.top + chrome.top,
                    bottom: safe.bottom + chrome.bottom,
                    left: 0,
                    right: 0,
                    display: "flex",
                    flexDirection: "column",
                    overflow: "hidden",
                    userSelect: "none",
                    touchAction: "none",
                  }}
                >
                  {preview}
                </div>
                <DeviceOverlay skin={skin} color={statusColor} background={statusBackground} />
                {empty && (
                  <div
                    aria-hidden
                    style={{
                      position: "absolute",
                      top: safe.top,
                      bottom: safe.bottom,
                      left: 0,
                      right: 0,
                      display: "grid",
                      placeItems: "center",
                      pointerEvents: "none",
                    }}
                  >
                    <div
                      style={{
                        textAlign: "center",
                        color: "#79747E",
                        fontFamily: "system-ui",
                        fontSize: 13,
                        maxWidth: 220,
                        lineHeight: 1.5,
                      }}
                    >
                      <MousePointerClick
                        style={{ margin: "0 auto 8px" }}
                        size={22}
                      />
                      Drag a widget from the library onto this screen, or press{" "}
                      <b>Add</b> next to a widget.
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-[var(--studio-panel)]/90 px-2 py-1 text-[11px] text-[var(--studio-muted)]">
        {active.name} ·{" "}
        {active.height === null
          ? `${active.width}px wide`
          : `${active.width}×${active.height}`}{" "}
        · {Math.round(zoom * 100)}% · Ctrl/⌘+scroll zoom · Space+drag pan
      </div>
    </div>
  );
}
