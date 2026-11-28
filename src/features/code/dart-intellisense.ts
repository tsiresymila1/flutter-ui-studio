/**
 * Studio-side help for the Dart body editors. Monaco itself has no Dart language service: these are the names in scope
 * (props, parameters, variables, functions) plus a positional structural scanner for inline diagnostics. No server needed.
 */

import { functionsOf, variablesOf, type ProjectDocument } from "@/core/document";

export type DartSuggestion = {
  label: string;
  insertText?: string;
  detail?: string;
  documentation?: string;
  kind: "variable" | "function" | "field" | "keyword" | "snippet";
};

export type DartMarker = {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  message: string;
  severity: "error" | "warning";
};

/** Variable and function names of the project, offered in every Dart body editor. */
export function projectSuggestions(doc: ProjectDocument): DartSuggestion[] {
  return [
    ...variablesOf(doc).filter((v) => v.type !== "json").map((v) => ({ label: v.name, detail: `state · ${v.type}`, kind: "variable" as const })),
    ...functionsOf(doc).map((f) => ({ label: f.name, detail: "function", kind: "function" as const })),
  ];
}

/** Dart type shown as the detail of a custom-widget prop completion. */
export const dartTypeLabel = (type: string): string =>
  ({ string: "String", int: "int", double: "double", bool: "bool", color: "Color", asset: "String (asset path)", select: "String", action: "VoidCallback" } as Record<string, string>)[type] ?? type;

const KEYWORDS: readonly DartSuggestion[] = [
  "return", "if", "else", "for", "while", "switch", "case", "default", "break", "continue",
  "final", "const", "var", "late", "true", "false", "null", "this", "async", "await", "in", "is", "as",
].map((label) => ({ label, kind: "keyword" }));

const SNIPPETS: readonly DartSuggestion[] = [
  { label: "Text(…)", insertText: "Text('${1:text}')", detail: "Text widget", kind: "snippet" },
  { label: "SizedBox(…)", insertText: "SizedBox(width: ${1:16}, height: ${1:16})", detail: "fixed space", kind: "snippet" },
  { label: "Container(…)", insertText: "Container(padding: const EdgeInsets.all(${1:8}))", kind: "snippet" },
  { label: "setState(…)", insertText: "setState(() {\n  $0\n});", detail: "rebuild", kind: "snippet" },
  { label: "debugPrint(…)", insertText: "debugPrint($0);", detail: "flutter/foundation.dart", kind: "snippet" },
  { label: "Navigator", insertText: "Navigator.of(context)", detail: "go_router / Navigator", kind: "snippet" },
  { label: "context", detail: "BuildContext", kind: "variable" },
];

/** Names in scope first (they win over the built-ins), then Dart keywords and snippets. */
export function dartSuggestions(extra: readonly DartSuggestion[] = []): DartSuggestion[] {
  const seen = new Set<string>();
  const all: DartSuggestion[] = [];
  for (const item of [...extra, ...KEYWORDS, ...SNIPPETS]) {
    if (seen.has(item.label)) continue;
    seen.add(item.label);
    all.push(item);
  }
  return all;
}

const CLOSERS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
type Pos = { line: number; column: number };
type Open = { ch: string; at: Pos; resume?: { quote: string; raw: boolean; at: Pos } };

/**
 * Structural check with positions, for Monaco markers. Delimiters are tracked outside strings and comments; a `${…}`
 * interpolation resumes the string after its `}`. This is not a Dart compiler — it only reports shapes that cannot
 * produce a valid generated file, like the studio's save-time `functionBodyError` check.
 */
export function dartMarkers(source: string): DartMarker[] {
  const markers: DartMarker[] = [];
  const stack: Open[] = [];
  const n = source.length;
  let i = 0;
  let line = 1;
  let column = 1;
  const here = (): Pos => ({ line, column });
  const take = (count = 1) => {
    for (let j = 0; j < count && i < n; j += 1) {
      if (source[i] === "\n") {
        line += 1;
        column = 1;
      } else column += 1;
      i += 1;
    }
  };
  const mark = (at: Pos, message: string) => markers.push({ line: at.line, column: at.column, endLine: at.line, endColumn: at.column + 1, message, severity: "error" });
  /** Reads to the closing quote, returning where an interpolation starts so the caller can push its brace. */
  const readString = (quote: string, raw: boolean): "closed" | "open" | Pos => {
    const triple = quote.length === 3;
    while (i < n) {
      if (!raw && source[i] === "\\") take(2);
      else if (!raw && source[i] === "$" && source[i + 1] === "{") {
        const at = here();
        take(2);
        return at;
      } else if (source.startsWith(quote, i)) {
        take(quote.length);
        return "closed";
      } else if (!triple && source[i] === "\n") return "open";
      else take();
    }
    return "open";
  };
  const continueString = (resume: { quote: string; raw: boolean; at: Pos }) => {
    const result = readString(resume.quote, resume.raw);
    if (result === "open") mark(resume.at, "Unterminated string");
    else if (result !== "closed") stack.push({ ch: "${", at: result, resume });
  };

  while (i < n) {
    const c = source[i];
    const two = source.slice(i, i + 2);
    if (two === "//") {
      while (i < n && source[i] !== "\n") take();
    } else if (two === "/*") {
      const at = here();
      let depth = 1;
      take(2);
      while (i < n && depth > 0) {
        const pair = source.slice(i, i + 2);
        if (pair === "/*") {
          depth += 1;
          take(2);
        } else if (pair === "*/") {
          depth -= 1;
          take(2);
        } else take();
      }
      if (depth > 0) mark(at, "Unterminated comment");
    } else if (c === "'" || c === '"') {
      const raw = i > 0 && source[i - 1] === "r";
      const quote = source.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
      const at = here();
      take(quote.length);
      const result = readString(quote, raw);
      if (result === "open") mark(at, "Unterminated string");
      else if (result !== "closed") stack.push({ ch: "${", at: result, resume: { quote, raw, at } });
    } else if (c === "(" || c === "[" || c === "{") {
      stack.push({ ch: c, at: here() });
      take();
    } else if (c === ")" || c === "]" || c === "}") {
      const open = stack.pop();
      if (!open) mark(here(), `Unexpected "${c}"`);
      else {
        const expected = open.ch === "${" ? "{" : open.ch;
        if (expected !== CLOSERS[c]) mark(here(), `"${c}" does not match "${expected}" from line ${open.at.line}`);
        take();
        if (open.resume) continueString(open.resume);
        continue;
      }
      take();
    } else take();
  }
  for (const open of stack) mark(open.at, open.ch === "${" ? "Unterminated interpolation" : `Unclosed "${open.ch}"`);
  return markers;
}
