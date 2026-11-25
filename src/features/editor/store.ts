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
import { createProject, getScreen, locateNodeInProject, type ProjectDocument, type ScreenDocument } from "@/core/document";

export type LeftTab = "widgets" | "screens" | "layers" | "theme" | "assets" | "components";
export type BottomTab = "code" | "diagnostics";
export type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";

export type DropFeedback = { nodeId: string; valid: boolean; reason: string | null } | null;

export type EditorState = {
  /** `false` until a project has been loaded from local storage (or created). */
  ready: boolean;
  history: History<ProjectDocument>;
  activeScreenId: string;
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  dropFeedback: DropFeedback;
  zoom: number;
  /** Incremented to ask the canvas to fit the screen into the viewport. */
  fitRequest: number;
  leftTab: LeftTab;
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
  setZoom: (zoom: number) => void;
  requestFit: () => void;
  setLeftTab: (tab: LeftTab) => void;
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

function sanitize(state: Pick<EditorState, "activeScreenId" | "selectedNodeId">, doc: ProjectDocument) {
  const activeScreenId = getScreen(doc, state.activeScreenId) ? state.activeScreenId : doc.screens[0]?.id ?? "";
  const selectedNodeId =
    state.selectedNodeId && locateNodeInProject(doc, state.selectedNodeId) ? state.selectedNodeId : null;
  return { activeScreenId, selectedNodeId };
}

function createInitialState(): Pick<EditorState, "history" | "activeScreenId"> {
  const doc = createProject("Untitled project");
  return { history: createHistory(doc), activeScreenId: doc.screens[0].id };
}

export const useEditorStore = create<EditorState>((set, get) => ({
  ready: false,
  ...createInitialState(),
  selectedNodeId: null,
  hoveredNodeId: null,
  dropFeedback: null,
  zoom: 1,
  fitRequest: 1,
  leftTab: "widgets",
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
    set((s) => (getScreen(s.history.present, screenId) ? { activeScreenId: screenId, selectedNodeId: null } : s)),
  setZoom: (zoom) => set({ zoom: clampZoom(zoom) }),
  requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),
  setLeftTab: (leftTab) => set({ leftTab }),
  setBottomOpen: (bottomOpen) => set({ bottomOpen }),
  openBottom: (bottomTab) => set({ bottomTab, bottomOpen: true }),
  notify: (kind, message) => set({ notice: { id: ++noticeCounter, kind, message } }),
  dismissNotice: () => set({ notice: null }),

  loadProject: (doc) =>
    set({
      ready: true,
      history: createHistory(doc),
      activeScreenId: doc.screens[0]?.id ?? "",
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
