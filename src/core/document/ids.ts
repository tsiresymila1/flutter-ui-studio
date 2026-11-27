import { nanoid } from "nanoid";

export const ID_PREFIXES = {
  project: "prj",
  screen: "scr",
  node: "nod",
  component: "cmp",
  asset: "ast",
  token: "tok",
  variable: "var",
  function: "fn",
  guard: "grd",
  customWidget: "cwd",
  connection: "con",
  endpoint: "end",
} as const;

export type IdKind = keyof typeof ID_PREFIXES;

/** Generates a stable, globally unique ID such as `nod_V1StGXR8_Z`. Never derived from array position. */
export function createId(kind: IdKind): string {
  return `${ID_PREFIXES[kind]}_${nanoid(10)}`;
}
