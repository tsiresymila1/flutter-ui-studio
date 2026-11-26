import { z } from "zod";

/** Dart keywords and core names a generated top-level function must not take. */
export const DART_RESERVED = new Set(
  (
    "abstract as assert async await break case catch class const continue covariant default deferred do dynamic else enum " +
    "export extends extension external factory false final finally for Function get hide if implements import in interface " +
    "is late library mixin new null of on operator part required rethrow return sealed set show static super switch sync " +
    "this throw true try typedef var void when while with yield main print"
  ).split(" "),
);

export const DART_FUNCTION_NAME = /^[a-z][A-Za-z0-9]*$/;

/** Why `name` cannot be the name of a generated Dart function, or `null` when it can. */
export function functionNameError(name: string): string | null {
  if (!DART_FUNCTION_NAME.test(name)) return "Use lowerCamelCase: a lowercase letter followed by letters and digits";
  if (DART_RESERVED.has(name)) return `"${name}" is reserved in Dart`;
  return null;
}

export const functionNameSchema = z.string().superRefine((name, ctx) => {
  const error = functionNameError(name);
  if (error) ctx.addIssue({ code: "custom", message: error });
});


/** A path into decoded JSON: `data.items`, `user.name`, `items[0].title`, `[0]` (letters, digits, `_`, dots and `[index]`). */
export const jsonPathSchema = z.string().max(120).regex(/^(?:[A-Za-z_][A-Za-z0-9_]*|\[\d+\])(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d+\])*$/, "Use a path like data.items or user.name or [0].title");
