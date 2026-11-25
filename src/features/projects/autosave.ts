import { useEditorStore } from "@/features/editor/store";
import { getStorage } from "./storage";

export const AUTOSAVE_DELAY_MS = 800;

let inFlight: Promise<void> | null = null;

/** Persists the current document now. Never reports success unless the write actually completed. */
export async function saveNow(): Promise<void> {
  if (inFlight) {
    await inFlight;
  }
  const store = useEditorStore.getState();
  if (!store.ready || store.saveStatus === "saved" || store.saveStatus === "idle") return;
  const doc = store.history.present;
  store.setSaveStatus("saving");
  inFlight = (async () => {
    try {
      await getStorage().save(doc);
      const after = useEditorStore.getState();
      // Edits made while the write was in flight stay "dirty" and are saved by the next tick.
      after.setSaveStatus(after.history.present === doc ? "saved" : "dirty");
    } catch (error) {
      useEditorStore.getState().setSaveStatus("error", error instanceof Error ? error.message : "Save failed");
    } finally {
      inFlight = null;
    }
  })();
  await inFlight;
}

/** Subscribes to document changes and saves after a quiet period. Returns an unsubscribe function. */
export function startAutosave(delay = AUTOSAVE_DELAY_MS): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void saveNow().then(() => {
      if (useEditorStore.getState().saveStatus === "dirty") schedule();
    }), delay);
  };

  const unsubscribe = useEditorStore.subscribe((state, prev) => {
    if (!state.ready || state.history.present === prev.history.present) return;
    if (state.saveStatus === "dirty") schedule();
  });

  const flush = () => {
    clearTimeout(timer);
    if (useEditorStore.getState().saveStatus === "dirty") void saveNow();
  };
  const onVisibility = () => document.visibilityState === "hidden" && flush();
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", onVisibility);

  return () => {
    clearTimeout(timer);
    unsubscribe();
    window.removeEventListener("pagehide", flush);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
