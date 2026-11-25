/** Minimal Dart expression tree + deterministic printer (there is no dart_style in the browser). */
export type DartExpr =
  | { kind: "raw"; code: string }
  | { kind: "call"; name: string; args: DartArg[] }
  | { kind: "list"; items: DartExpr[] };

export type DartArg = { name?: string; value: DartExpr };

export const raw = (code: string): DartExpr => ({ kind: "raw", code });
export const call = (name: string, args: DartArg[] = []): DartExpr => ({ kind: "call", name, args });
export const list = (items: DartExpr[]): DartExpr => ({ kind: "list", items });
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
