/** Minimal Dart expression tree + deterministic printer (there is no dart_style in the browser). */
export type DartExpr =
  | { kind: "raw"; code: string }
  | { kind: "call"; name: string; args: DartArg[] }
  | { kind: "list"; items: DartExpr[] }
  /** Collection-if: `if (test) item`, only valid as a list item. */
  | { kind: "if"; test: string; then: DartExpr }
  /** `test ? then : otherwise`. */
  | { kind: "ternary"; test: string; then: DartExpr; otherwise: DartExpr };

export type DartArg = { name?: string; value: DartExpr };

export const raw = (code: string): DartExpr => ({ kind: "raw", code });
export const call = (name: string, args: DartArg[] = []): DartExpr => ({ kind: "call", name, args });
export const list = (items: DartExpr[]): DartExpr => ({ kind: "list", items });
export const ifItem = (test: string, then: DartExpr): DartExpr => ({ kind: "if", test, then });
export const ternary = (test: string, then: DartExpr, otherwise: DartExpr): DartExpr => ({ kind: "ternary", test, then, otherwise });
export const named = (name: string, value: DartExpr): DartArg => ({ name, value });
export const positional = (value: DartExpr): DartArg => ({ value });

export const MAX_COLUMNS = 80;
const INDENT = 2;

function inline(expr: DartExpr): string {
  switch (expr.kind) {
    case "raw":
      return expr.code;
    case "list":
      return `[${expr.items.map(inline).join(", ")}]`;
    case "if":
      return `if (${expr.test}) ${inline(expr.then)}`;
    case "ternary":
      return `${expr.test} ? ${inline(expr.then)} : ${inline(expr.otherwise)}`;
    case "call":
      return `${expr.name}(${expr.args.map((a) => (a.name ? `${a.name}: ` : "") + inline(a.value)).join(", ")})`;
  }
}

/**
 * Prints `expr` starting at column `col`, with continuation lines indented relative to `indent`.
 * Stays on one line when it fits in 80 columns (leaving room for a trailing `,`/`;`); otherwise
 * breaks one argument/item per line with trailing commas, matching `dart format` conventions.
 */
export function printExpr(expr: DartExpr, indent: number, col: number): string {
  const flat = inline(expr);
  if (expr.kind === "raw" || col + flat.length + 1 <= MAX_COLUMNS) return flat;

  const pad = " ".repeat(indent + INDENT);
  const close = " ".repeat(indent);
  if (expr.kind === "if") {
    const head = `if (${expr.test}) `;
    return `${head}${printExpr(expr.then, indent, col + head.length)}`;
  }
  if (expr.kind === "ternary") {
    const arm = " ".repeat(indent + 2 * INDENT);
    return `${expr.test}\n${arm}? ${printExpr(expr.then, indent + 2 * INDENT, indent + 2 * INDENT + 2)}\n${arm}: ${printExpr(expr.otherwise, indent + 2 * INDENT, indent + 2 * INDENT + 2)}`;
  }
  if (expr.kind === "list") {
    const body = expr.items.map((item) => `${pad}${printExpr(item, indent + INDENT, indent + INDENT)},`).join("\n");
    return `[\n${body}\n${close}]`;
  }
  const body = expr.args
    .map((a) => {
      const prefix = a.name ? `${a.name}: ` : "";
      return `${pad}${prefix}${printExpr(a.value, indent + INDENT, indent + INDENT + prefix.length)},`;
    })
    .join("\n");
  return `${expr.name}(\n${body}\n${close})`;
}
