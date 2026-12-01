import { create } from "zustand";
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redo as redoHistory,
  undo as undoHistory,
  type Command,
  type CommandResult,
  type History,
} from "@/core/commands";
import { useMemo } from "react";
import {
  createStarterProject,
  getComponent,
  getScreen,
  locateNodeInProject,
  type ProjectDocument,
  type ScaffoldConfig,
  type ScreenDocument,
  type WidgetNode,
} from "@/core/document";

export type LeftTab = "widgets" | "screens" | "theme" | "logic" | "flows" | "assets" | "components" | "l10n" | "mobile";
export type FlowRequest = { nodeId: string | null; screenId: string | null; path: string };
export type BottomTab = "code" | "diagnostics";
export type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";

/** `nodeId` is highlighted on the canvas; `row` tells the Layers tree where to draw its insertion marker. */
export type DropFeedback = {
  nodeId: string;
  valid: boolean;
  reason: string | null;
  row?: { targetId: string; placement: "before" | "inside" | "after" };
} | null;

export type EditorState = {
  /** `false` until a project has been loaded from local storage (or created). */
  ready: boolean;
  history: History<ProjectDocument>;
  activeScreenId: string;
  /** When set, the canvas, layers and insertion target this component's definition instead of the screen. */
  activeComponentId: string | null;
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  dropFeedback: DropFeedback;
  zoom: number;
  /** Which theme brightness the canvas shows (`null` = the app theme's mode). Editor state, not part of the project. */
  previewBrightness: "light" | "dark" | null;
  /** Whether the canvas applies conditional UI (visibility conditions and prop rules, with variables at their initial values). Editor state, not part of the project. */
  previewConditions: boolean;
  /** Incremented to ask the canvas to fit the screen into the viewport. */
  fitRequest: number;
  leftTab: LeftTab;
  /** Set by the Flows tab: the inspector opens the flow editor of this widget prop (`nodeId` + `path`) or screen event (`screenId` + `path`), then clears it. */
  flowRequest: FlowRequest | null;
  bottomOpen: boolean;
  bottomTab: BottomTab;
  notice: { id: number; kind: "error" | "info"; message: string } | null;
  saveStatus: SaveStatus;
  saveError: string | null;
  shortcutsOpen: boolean;

  run: (command: Command) => CommandResult;
  undo: () => void;
  redo: () => void;
  select: (nodeId: string | null) => void;
  hover: (nodeId: string | null) => void;
  setDropFeedback: (feedback: DropFeedback) => void;
  setActiveScreen: (screenId: string) => void;
  /** Opens a component definition for editing (`null` goes back to the active screen). */
  setActiveComponent: (componentId: string | null) => void;
  setZoom: (zoom: number) => void;
  setPreviewBrightness: (brightness: "light" | "dark" | null) => void;
  setPreviewConditions: (on: boolean) => void;
  requestFit: () => void;
  setLeftTab: (tab: LeftTab) => void;
  requestFlow: (request: FlowRequest | null) => void;
  setBottomOpen: (open: boolean) => void;
  openBottom: (tab: BottomTab) => void;
  notify: (kind: "error" | "info", message: string) => void;
  dismissNotice: () => void;
  /** Replaces the current project and clears history/selection. */
  loadProject: (doc: ProjectDocument) => void;
  setSaveStatus: (status: SaveStatus, error?: string | null) => void;
  setShortcutsOpen: (open: boolean) => void;
};

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 2;
export const clampZoom = (z: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100));

let noticeCounter = 0;

function sanitize(state: Pick<EditorState, "activeScreenId" | "activeComponentId" | "selectedNodeId">, doc: ProjectDocument) {
  const activeScreenId = getScreen(doc, state.activeScreenId) ? state.activeScreenId : doc.screens[0]?.id ?? "";
  const activeComponentId = state.activeComponentId && getComponent(doc, state.activeComponentId) ? state.activeComponentId : null;
  const selectedNodeId =
    state.selectedNodeId && locateNodeInProject(doc, state.selectedNodeId) ? state.selectedNodeId : null;
  return { activeScreenId, activeComponentId, selectedNodeId };
}

function createInitialState(): Pick<EditorState, "history" | "activeScreenId"> {
  const doc = createStarterProject("Untitled project");
  return { history: createHistory(doc), activeScreenId: doc.screens[0].id };
}

export const useEditorStore = create<EditorState>((set, get) => ({
  ready: false,
  ...createInitialState(),
  activeComponentId: null,
  selectedNodeId: null,
  hoveredNodeId: null,
  dropFeedback: null,
  zoom: 1,
  previewBrightness: null,
  previewConditions: true,
  fitRequest: 1,
  leftTab: "widgets",
  flowRequest: null,
  bottomOpen: false,
  bottomTab: "code",
  notice: null,
  saveStatus: "idle",
  saveError: null,
  shortcutsOpen: false,

  run: (command) => {
    const { history } = get();
    const result = command(history.present);
    if (!result.ok) {
      get().notify("error", result.error.message);
      return result;
    }
    const next = pushHistory(history, result.doc, { label: result.meta.label, coalesceKey: result.meta.coalesceKey });
    set((s) => {
      const wanted = {
        activeScreenId: result.meta.activeScreenId ?? s.activeScreenId,
        // Switching screen (add/duplicate/delete) leaves component editing.
        activeComponentId: result.meta.activeScreenId ? null : s.activeComponentId,
        selectedNodeId: result.meta.selectNodeId !== undefined ? result.meta.selectNodeId : s.selectedNodeId,
      };
      return {
        history: next,
        notice: null,
        ...sanitize(wanted, result.doc),
        saveStatus: s.ready ? "dirty" : s.saveStatus,
      };
    });
    return result;
  },

  undo: () => {
    const { history } = get();
    if (!canUndo(history)) return;
    const next = undoHistory(history);
    set((s) => ({ history: next, hoveredNodeId: null, ...sanitize(s, next.present), saveStatus: "dirty" }));
  },

  redo: () => {
    const { history } = get();
    if (!canRedo(history)) return;
    const next = redoHistory(history);
    set((s) => ({ history: next, hoveredNodeId: null, ...sanitize(s, next.present), saveStatus: "dirty" }));
  },

  select: (selectedNodeId) => set({ selectedNodeId }),
  hover: (hoveredNodeId) => set({ hoveredNodeId }),
  setDropFeedback: (dropFeedback) => set({ dropFeedback }),
  setActiveScreen: (screenId) =>
    set((s) =>
      getScreen(s.history.present, screenId) ? { activeScreenId: screenId, activeComponentId: null, selectedNodeId: null, fitRequest: s.fitRequest + 1 } : s,
    ),
  setActiveComponent: (componentId) =>
    set((s) => {
      if (componentId === null) return { activeComponentId: null, selectedNodeId: null, fitRequest: s.fitRequest + 1 };
      const component = getComponent(s.history.present, componentId);
      return component ? { activeComponentId: componentId, selectedNodeId: null, fitRequest: s.fitRequest + 1 } : s;
    }),
  setZoom: (zoom) => set({ zoom: clampZoom(zoom) }),
  setPreviewBrightness: (previewBrightness) => set({ previewBrightness }),
  setPreviewConditions: (previewConditions) => set({ previewConditions }),
  requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),
  setLeftTab: (leftTab) => set({ leftTab }),
  requestFlow: (flowRequest) => set({ flowRequest }),
  setBottomOpen: (bottomOpen) => set({ bottomOpen }),
  openBottom: (bottomTab) => set({ bottomTab, bottomOpen: true }),
  notify: (kind, message) => set({ notice: { id: ++noticeCounter, kind, message } }),
  dismissNotice: () => set({ notice: null }),

  loadProject: (doc) =>
    set({
      ready: true,
      history: createHistory(doc),
      activeScreenId: doc.screens[0]?.id ?? "",
      activeComponentId: null,
      selectedNodeId: null,
      hoveredNodeId: null,
      dropFeedback: null,
      saveStatus: "saved",
      saveError: null,
      fitRequest: get().fitRequest + 1,
    }),

  setSaveStatus: (saveStatus, saveError = null) => set({ saveStatus, saveError }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
}));

/* ------------------------------------------------------------- selectors */

export const selectDoc = (s: EditorState): ProjectDocument => s.history.present;

export function selectActiveScreen(s: EditorState): ScreenDocument {
  const doc = s.history.present;
  return getScreen(doc, s.activeScreenId) ?? doc.screens[0];
}

export const selectCanUndo = (s: EditorState): boolean => canUndo(s.history);
export const selectCanRedo = (s: EditorState): boolean => canRedo(s.history);
export const selectUndoLabel = (s: EditorState): string | null => s.history.past[s.history.past.length - 1]?.label ?? null;
export const selectRedoLabel = (s: EditorState): string | null => s.history.future[0]?.label ?? null;

/* ------------------------------------------------------------- active root */

/** What the canvas/layers currently edit: a screen, or a component definition. */
export type ActiveRoot = {
  kind: "screen" | "component";
  id: string;
  name: string;
  root: WidgetNode;
  width: number;
  /** `null` for components: they are as tall as their content. */
  height: number | null;
  /** Screen chrome (app bar, bottom navigation…); never set for components. */
  scaffold?: ScaffoldConfig;
  /** Position of the screen in the project; the first one is the app's home. */
  screenIndex?: number;
  /** Components only: the node that receives each instance's children. */
  slotNodeId?: string;
  slots?: { key: string; nodeId: string }[];
  /** Screens only: the go_router path, if the screen has an explicit one. */
  route?: string;
};

export function deriveActiveRoot(doc: ProjectDocument, screenId: string, componentId: string | null): ActiveRoot {
  const component = componentId ? getComponent(doc, componentId) : null;
  if (component) return { kind: "component", id: component.id, name: component.name, root: component.root, width: COMPONENT_PREVIEW_WIDTH, height: null, slotNodeId: component.slotNodeId, slots: component.slots };
  const screen = getScreen(doc, screenId) ?? doc.screens[0];
  return {
    kind: "screen",
    id: screen.id,
    name: screen.name,
    root: screen.root,
    width: screen.width,
    height: screen.height,
    scaffold: screen.scaffold,
    route: screen.route,
    screenIndex: doc.screens.indexOf(screen),
  };
}

export const COMPONENT_PREVIEW_WIDTH = 393;

/** Id of the root widget of whatever is being edited (outside React, e.g. in actions). */
export const activeRootNodeId = (s: EditorState): string => deriveActiveRoot(s.history.present, s.activeScreenId, s.activeComponentId).root.id;

/** Stable across renders while neither the document nor the target changes (selectors must not allocate). */
export function useActiveRoot(): ActiveRoot {
  const doc = useEditorStore(selectDoc);
  const screenId = useEditorStore((s) => s.activeScreenId);
  const componentId = useEditorStore((s) => s.activeComponentId);
  return useMemo(() => deriveActiveRoot(doc, screenId, componentId), [doc, screenId, componentId]);
}

// Development only: lets browser automation load a project and read the store (`window.__studio`).
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") (window as unknown as { __studio?: typeof useEditorStore }).__studio = useEditorStore;
