/** The `#word` being typed just before the caret, or null. `#` starts a suggestion; letters, digits, `_` and `.` continue it. */
export function hashQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const m = /(^|[\s([{,:="'>])#([A-Za-z0-9_.]*)$/.exec(before);
  if (!m) return null;
  return { start: before.length - m[2].length - 1, query: m[2] };
}

/** `text` with the `#query` before the caret replaced by `token`; returns the new text and where the caret goes. */
export function applyToken(text: string, caret: number, token: string): { text: string; caret: number } {
  const hit = hashQuery(text, caret);
  if (!hit) return { text, caret };
  const next = `${text.slice(0, hit.start)}${token}${text.slice(caret)}`;
  return { text: next, caret: hit.start + token.length };
}

export type Suggestion = {
  /** Unique key. */
  id: string;
  group: string;
  /** What the author sees and filters on. */
  label: string;
  /** What is inserted: `{{state.count}}`. */
  token: string;
  hint?: string;
};

/** Suggestions whose label or group starts with / contains the query, best matches (prefix) first. */
export function filterSuggestions(all: readonly Suggestion[], query: string): Suggestion[] {
  const q = query.toLowerCase();
  if (!q) return [...all];
  const starts: Suggestion[] = [];
  const contains: Suggestion[] = [];
  for (const s of all) {
    const label = s.label.toLowerCase();
    if (label.startsWith(q)) starts.push(s);
    else if (label.includes(q) || s.group.toLowerCase().startsWith(q)) contains.push(s);
  }
  return [...starts, ...contains];
}
