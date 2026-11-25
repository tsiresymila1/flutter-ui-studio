export type HistoryEntry<T> = { state: T; label: string };

export type History<T> = {
  past: HistoryEntry<T>[];
  present: T;
  future: HistoryEntry<T>[];
  /** Used to merge rapid edits (e.g. typing in an inspector field) into one undo step. */
  lastCoalesce?: { key: string; at: number };
};

export const HISTORY_LIMIT = 200;
export const COALESCE_WINDOW_MS = 1000;

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

export type PushMeta = { label: string; coalesceKey?: string; now?: number };

/** Records `next` as the new present. Redo history is discarded. Identical state is a no-op. */
export function pushHistory<T>(history: History<T>, next: T, meta: PushMeta): History<T> {
  if (next === history.present) return history;
  const now = meta.now ?? Date.now();
  const canMerge =
    meta.coalesceKey !== undefined &&
    history.lastCoalesce?.key === meta.coalesceKey &&
    now - history.lastCoalesce.at <= COALESCE_WINDOW_MS &&
    history.past.length > 0;

  const lastCoalesce = meta.coalesceKey !== undefined ? { key: meta.coalesceKey, at: now } : undefined;
  if (canMerge) return { past: history.past, present: next, future: [], lastCoalesce };

  const past = [...history.past, { state: history.present, label: meta.label }];
  if (past.length > HISTORY_LIMIT) past.splice(0, past.length - HISTORY_LIMIT);
  return { past, present: next, future: [], lastCoalesce };
}

export function canUndo<T>(h: History<T>): boolean {
  return h.past.length > 0;
}
export function canRedo<T>(h: History<T>): boolean {
  return h.future.length > 0;
}

export function undo<T>(h: History<T>): History<T> {
  const entry = h.past[h.past.length - 1];
  if (!entry) return h;
  return {
    past: h.past.slice(0, -1),
    present: entry.state,
    future: [{ state: h.present, label: entry.label }, ...h.future],
  };
}

export function redo<T>(h: History<T>): History<T> {
  const entry = h.future[0];
  if (!entry) return h;
  return {
    past: [...h.past, { state: h.present, label: entry.label }],
    present: entry.state,
    future: h.future.slice(1),
  };
}

/** Replaces the present and clears history (e.g. when opening another project). */
export function resetHistory<T>(present: T): History<T> {
  return createHistory(present);
}
