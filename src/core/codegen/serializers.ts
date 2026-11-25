import { ICON_NAMES, hexToFlutterArgb, type Alignment, type Dimension, type EdgeInsets, type Radius } from "@/core/document";
import { call, named, raw, type DartArg, type DartExpr } from "./dart-ast";

/** Dart single-quoted string literal. Escapes `\`, `'`, `$` (interpolation), and control characters. */
export function dartString(value: string): DartExpr {
  let out = "";
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === "\\") out += "\\\\";
    else if (ch === "'") out += "\\'";
    else if (ch === "$") out += "\\$";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (code < 0x20 || code === 0x7f || code === 0x2028 || code === 0x2029) out += `\\u{${code.toString(16)}}`;
    else out += ch;
  }
  return raw(`'${out}'`);
}

/** Plain decimal notation (never exponent form). Throws on non-finite input; documents are validated before codegen. */
export function dartNumber(n: number): DartExpr {
  if (!Number.isFinite(n)) throw new Error(`Cannot serialize non-finite number: ${String(n)}`);
  if (Object.is(n, -0)) return raw("0");
  let s = String(n);
  if (/e/i.test(s)) s = Math.abs(n) >= 1 ? BigInt(n).toString() : n.toFixed(20).replace(/\.?0+$/, "");
  return raw(s);
}

export function dartDimension(d: Dimension): DartExpr {
  return d === "infinity" ? raw("double.infinity") : dartNumber(d);
}

export function dartColorLiteral(hex: string): DartExpr {
  return call("Color", [{ value: raw(`0x${hexToFlutterArgb(hex)}`) }]);
}

export function dartEdgeInsets(e: EdgeInsets): DartExpr {
  const { top, right, bottom, left } = e;
  if (top === 0 && right === 0 && bottom === 0 && left === 0) return raw("EdgeInsets.zero");
  if (top === right && right === bottom && bottom === left) return call("EdgeInsets.all", [{ value: dartNumber(top) }]);
  if (top === bottom && left === right) {
    const args: DartArg[] = [];
    if (left !== 0) args.push(named("horizontal", dartNumber(left)));
    if (top !== 0) args.push(named("vertical", dartNumber(top)));
    return call("EdgeInsets.symmetric", args);
  }
  const args: DartArg[] = [];
  if (left !== 0) args.push(named("left", dartNumber(left)));
  if (top !== 0) args.push(named("top", dartNumber(top)));
  if (right !== 0) args.push(named("right", dartNumber(right)));
  if (bottom !== 0) args.push(named("bottom", dartNumber(bottom)));
  return call("EdgeInsets.only", args);
}

const ALIGNMENT_NAMES: ReadonlySet<string> = new Set<Alignment>([
  "topLeft", "topCenter", "topRight", "centerLeft", "center", "centerRight", "bottomLeft", "bottomCenter", "bottomRight",
]);

export function dartAlignment(a: Alignment): DartExpr {
  if (!ALIGNMENT_NAMES.has(a)) throw new Error(`Unknown alignment: ${a}`);
  return raw(`Alignment.${a}`);
}

const ICON_SET: ReadonlySet<string> = new Set(ICON_NAMES);
export function dartIcon(name: string): DartExpr {
  if (!ICON_SET.has(name)) throw new Error(`Unknown icon: ${name}`);
  return raw(`Icons.${name}`);
}

/** `BorderRadius.circular(n)` for a uniform radius, `BorderRadius.only(...)` per corner. */
export function dartRadius(r: Radius): DartExpr {
  if (typeof r === "number") return call("BorderRadius.circular", [{ value: dartNumber(r) }]);
  const corners = (["topLeft", "topRight", "bottomLeft", "bottomRight"] as const)
    .filter((k) => r[k] !== 0)
    .map((k) => named(k, call("Radius.circular", [{ value: dartNumber(r[k]) }])));
  return corners.length ? call("BorderRadius.only", corners) : raw("BorderRadius.zero");
}

/** Maps a validated enum value onto a Dart enum member through an explicit allow-list. */
export function dartEnum(enumName: string, value: string, allowed: readonly string[]): DartExpr {
  if (!allowed.includes(value)) throw new Error(`Invalid ${enumName} value: ${value}`);
  return raw(`${enumName}.${value}`);
}

export const MAIN_AXIS = ["start", "center", "end", "spaceBetween", "spaceAround", "spaceEvenly"] as const;
export const CROSS_AXIS = ["start", "center", "end", "stretch"] as const;
export const MAIN_AXIS_SIZE = ["min", "max"] as const;
export const TEXT_ALIGN = ["left", "center", "right", "justify", "start", "end"] as const;
export const TEXT_OVERFLOW = ["clip", "ellipsis", "fade"] as const;
export const TEXT_DECORATION = ["none", "underline", "overline", "lineThrough"] as const;
export const CLIP = ["none", "hardEdge", "antiAlias", "antiAliasWithSaveLayer"] as const;
export const WRAP_ALIGNMENT = ["start", "center", "end", "spaceBetween", "spaceAround", "spaceEvenly"] as const;
export const WRAP_CROSS = ["start", "center", "end"] as const;
export const KEYBOARD_TYPE_DART: Record<string, string> = {
  text: "TextInputType.text",
  multiline: "TextInputType.multiline",
  number: "TextInputType.number",
  phone: "TextInputType.phone",
  email: "TextInputType.emailAddress",
  url: "TextInputType.url",
};
export const TEXT_FIELD_ALIGN = ["left", "center", "right", "start", "end"] as const;

/** Converts a human name into a valid, lowerCamelCase Dart identifier. */
const RESERVED = new Set(["abstract", "as", "assert", "async", "await", "break", "case", "catch", "class", "const", "continue", "default", "do", "dynamic", "else", "enum", "export", "extends", "extension", "external", "factory", "false", "final", "finally", "for", "get", "if", "implements", "import", "in", "interface", "is", "late", "library", "mixin", "new", "null", "on", "operator", "part", "required", "rethrow", "return", "set", "static", "super", "switch", "this", "throw", "true", "try", "typedef", "var", "void", "while", "with", "yield"]);

export function toWords(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
}

export function toCamelCase(name: string, fallback = "value"): string {
  const words = toWords(name);
  if (words.length === 0) return fallback;
  let id = words.map((w, i) => (i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase())).join("");
  if (/^[0-9]/.test(id)) id = `v${id[0].toUpperCase()}${id.slice(1)}`;
  return RESERVED.has(id) ? `${id}Value` : id;
}

export function toPascalCase(name: string, fallback = "Screen"): string {
  const words = toWords(name);
  if (words.length === 0) return fallback;
  const id = words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join("");
  return /^[0-9]/.test(id) ? `S${id}` : id;
}

export function toSnakeCase(pascalOrName: string): string {
  return toWords(pascalOrName)
    .map((w) => w.toLowerCase())
    .join("_");
}

/** Returns `base`, or `base2`, `base3`… so that it is not in `taken`; adds the result to `taken`. */
export function uniqueName(base: string, taken: Set<string>): string {
  let name = base;
  for (let i = 2; taken.has(name); i += 1) name = `${base}${i}`;
  taken.add(name);
  return name;
}
