import { z } from "zod";
import { functionNameError } from "./values";
import type { ProjectDocument } from "./types";

/** A function an action can call, with a Dart body written in the studio. Matched to `call` actions by `name`. */
export type FunctionDefinition = {
  id: string;
  name: string;
  body: string;
  imports?: string[];
  /** Declared parameters (after `WidgetRef ref`). Absent = the signature is inferred from the call sites. */
  params?: FunctionParam[];
  /** Declared return type. Absent = inferred from the call sites (`void` when nothing uses a result). */
  returns?: FunctionValueType | "void";
  /** Whether the declared return may be null (only meaningful with `returns`). */
  returnsNullable?: boolean;
  /** Doc comment written above the function in the export. */
  doc?: string;
};
export const FUNCTION_VALUE_TYPES = ["string", "int", "double", "bool"] as const;
export type FunctionValueType = (typeof FUNCTION_VALUE_TYPES)[number];
export type FunctionParam = { name: string; type: FunctionValueType; nullable?: boolean };
export const FUNCTION_PARAM_LIMIT = 6;
export const FUNCTION_DOC_LIMIT = 500;
export const FUNCTION_DART_TYPES: Record<FunctionValueType, string> = { string: "String", int: "int", double: "double", bool: "bool" };
/** Dart type of a parameter or return, with `?` when it was declared nullable. */
export const functionDartType = (type: FunctionValueType | "void", nullable = false): string =>
  type === "void" ? "void" : nullable ? `${FUNCTION_DART_TYPES[type]}?` : FUNCTION_DART_TYPES[type];

const PARAM_RESERVED = new Set(["ref", "value", "context"]);

/** Why `params` cannot be a parameter list, or `null`. Names are Dart identifiers, unique, and not `ref`/`value`/`context`. */
export function functionParamsError(params: readonly FunctionParam[]): string | null {
  if (params.length > FUNCTION_PARAM_LIMIT) return `At most ${FUNCTION_PARAM_LIMIT} parameters`;
  const seen = new Set<string>();
  for (const p of params) {
    const bad = functionNameError(p.name);
    if (bad) return `Parameter "${p.name}": ${bad}`;
    if (PARAM_RESERVED.has(p.name)) return `Parameter "${p.name}": "${p.name}" is used by the generated code`;
    if (seen.has(p.name)) return `Parameter "${p.name}" is listed twice`;
    seen.add(p.name);
  }
  return null;
}

export const FUNCTION_BODY_LIMIT = 20_000;
export const FUNCTION_IMPORT_LIMIT = 10;
const IMPORT_PATTERN = /^(dart:[a-z_]+(\/[a-z_]+)?|package:[a-z][a-z0-9_]*\/[A-Za-z0-9_/.\-]+\.dart)$/;

/** Why `uri` cannot be an import of a generated file, or `null`. */
export function functionImportError(uri: string): string | null {
  return IMPORT_PATTERN.test(uri) ? null : `"${uri}" is not a dart: or package: import (e.g. package:http/http.dart)`;
}

const nameSchema = z.string().superRefine((name, ctx) => {
  const error = functionNameError(name);
  if (error) ctx.addIssue({ code: "custom", message: error });
});

export const functionDefinitionSchema = z.strictObject({
  id: z.string().min(1),
  name: nameSchema,
  body: z.string(),
  params: z
    .array(z.strictObject({ name: z.string(), type: z.enum(FUNCTION_VALUE_TYPES), nullable: z.boolean().optional() }))
    .superRefine((params, ctx) => {
      const error = functionParamsError(params);
      if (error) ctx.addIssue({ code: "custom", message: error });
    })
    .optional(),
  returns: z.enum([...FUNCTION_VALUE_TYPES, "void"]).optional(),
  returnsNullable: z.boolean().optional(),
  doc: z.string().max(FUNCTION_DOC_LIMIT).optional(),
  imports: z
    .array(
      z.string().superRefine((uri, ctx) => {
        const error = functionImportError(uri);
        if (error) ctx.addIssue({ code: "custom", message: error });
      }),
    )
    .max(FUNCTION_IMPORT_LIMIT)
    .optional(),
});
export const functionsSchema = z.array(functionDefinitionSchema);

export const defaultFunctionBody = (name: string): string => `// TODO: implement ${name}\n`;

const CLOSERS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

type Open = { ch: string; line: number; resume?: { quote: string; raw: boolean; line: number } };

/**
 * Heuristic check that a body cannot break the generated file: delimiters balance outside strings and comments (string
 * interpolations `${…}` are code), and no string or block comment is left open. The studio cannot compile Dart; `null`
 * only means "looks structurally fine".
 */
export function functionBodyError(body: string): string | null {
  if (body.length > FUNCTION_BODY_LIMIT) return `The body is longer than 20 000 characters`;
  const stack: Open[] = [];
  const n = body.length;
  let line = 1;
  let i = 0;
  const take = (k = 1) => {
    for (let j = 0; j < k; j += 1) if (body[i + j] === "\n") line += 1;
    i += k;
  };
  /** Reads string content from `i` up to the closing quote (`"closed"`), an interpolation (`"interp"`) or the end. */
  const readString = (quote: string, raw: boolean): "closed" | "interp" | "open" => {
    const triple = quote.length === 3;
    while (i < n) {
      if (!raw && body[i] === "\\") take(2);
      else if (!raw && body[i] === "$" && body[i + 1] === "{") {
        take(2);
        return "interp";
      } else if (body.startsWith(quote, i)) {
        take(quote.length);
        return "closed";
      } else if (!triple && body[i] === "\n") return "open";
      else take();
    }
    return "open";
  };
  while (i < n) {
    const c = body[i];
    const two = body.slice(i, i + 2);
    if (two === "//") {
      while (i < n && body[i] !== "\n") i += 1;
    } else if (two === "/*") {
      const start = line;
      let depth = 1; // Dart block comments nest
      take(2);
      while (i < n && depth > 0) {
        const pair = body.slice(i, i + 2);
        if (pair === "/*") {
          depth += 1;
          take(2);
        } else if (pair === "*/") {
          depth -= 1;
          take(2);
        } else take();
      }
      if (depth > 0) return `Unterminated comment starting at line ${start}`;
    } else if (c === "'" || c === '"') {
      const raw = i > 0 && body[i - 1] === "r";
      const quote = body.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
      const start = line;
      take(quote.length);
      const result = readString(quote, raw);
      if (result === "open") return `Unterminated string starting at line ${start}`;
      if (result === "interp") stack.push({ ch: "${", line, resume: { quote, raw, line: start } });
    } else if (c === "(" || c === "[" || c === "{") {
      stack.push({ ch: c, line });
      take();
    } else if (c === ")" || c === "]" || c === "}") {
      const open = stack.pop();
      if (!open) return `Unexpected "${c}" at line ${line}`;
      const expected = open.ch === "${" ? "{" : open.ch;
      if (expected !== CLOSERS[c]) return `"${c}" at line ${line} does not match "${open.ch === "${" ? "${" : open.ch}" from line ${open.line}`;
      take();
      if (open.resume) {
        const result = readString(open.resume.quote, open.resume.raw);
        if (result === "open") return `Unterminated string starting at line ${open.resume.line}`;
        if (result === "interp") stack.push({ ch: "${", line, resume: open.resume });
      }
    } else take();
  }
  const left = stack.pop();
  return left ? `"${left.ch}" at line ${left.line} is never closed` : null;
}

/* ------------------------------------------------------------ call sites */

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Names of the functions called by `call` actions found anywhere inside `value` (props, scaffold, overrides, variants). */
export function callNames(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v) => callNames(v, out));
  else if (isRecord(value)) {
    if (value.type === "call" && typeof value.name === "string") out.push(value.name);
    Object.values(value).forEach((v) => callNames(v, out));
  }
  return out;
}

/** Renames `call` actions from `from` to `to` inside `value`, in place. */
export function renameCalls(value: unknown, from: string, to: string): void {
  if (Array.isArray(value)) value.forEach((v) => renameCalls(v, from, to));
  else if (isRecord(value)) {
    if (value.type === "call" && value.name === from) value.name = to;
    Object.values(value).forEach((v) => renameCalls(v, from, to));
  }
}

export type FunctionHome = { type: "feature"; screenId: string } | { type: "shared" };

type Walkable = { props?: unknown; children: Walkable[] };
const nodeValues = (node: Walkable, visit: (v: unknown) => void): void => {
  if (node.props !== undefined) visit(node.props);
  node.children.forEach((c) => nodeValues(c, visit));
};

/**
 * Where each called function is exported: the feature of the one screen that calls it, or `shared` when several screens or a
 * component do. Only called names appear. Derived from usage, so it follows the document.
 */
export function functionHomes(doc: ProjectDocument): Map<string, FunctionHome> {
  const screens = new Map<string, Set<string>>();
  const shared = new Set<string>();
  for (const screen of doc.screens) {
    const add = (v: unknown) => {
      for (const name of callNames(v)) (screens.get(name) ?? screens.set(name, new Set()).get(name))?.add(screen.id);
    };
    nodeValues(screen.root as unknown as Walkable, add);
    add(screen.scaffold);
  }
  for (const component of doc.components) {
    const add = (v: unknown) => callNames(v).forEach((name) => shared.add(name));
    nodeValues(component.root as unknown as Walkable, add);
    add(component.variants);
  }
  const homes = new Map<string, FunctionHome>();
  for (const [name, ids] of screens) homes.set(name, ids.size === 1 && !shared.has(name) ? { type: "feature", screenId: [...ids][0] } : { type: "shared" });
  for (const name of shared) homes.set(name, { type: "shared" });
  return homes;
}

export const functionsOf = (doc: ProjectDocument): FunctionDefinition[] => doc.functions ?? [];
export const getFunction = (doc: ProjectDocument, id: string): FunctionDefinition | undefined => functionsOf(doc).find((f) => f.id === id);

/** How many `call` actions use each function name, across screens (nodes + scaffold) and components. */
export function callCounts(doc: ProjectDocument): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (v: unknown) => {
    for (const name of callNames(v)) counts.set(name, (counts.get(name) ?? 0) + 1);
  };
  for (const s of doc.screens) {
    nodeValues(s.root as unknown as Walkable, add);
    add(s.scaffold);
  }
  for (const c of doc.components) {
    nodeValues(c.root as unknown as Walkable, add);
    add(c.variants);
  }
  return counts;
}
