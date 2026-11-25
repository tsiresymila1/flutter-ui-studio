import { produce } from "immer";
import {
  createId,
  hexColorSchema,
  appThemeSchema,
  nodeReferences,
  overrideColorRefs,
  textStyleSchema,
  walkProjectNodes,
  type AppTheme,
  type ProjectDocument,
  type TextStyleToken,
} from "@/core/document";
import { fail, succeed, type CommandResult } from "./result";

function countUsages(doc: ProjectDocument, kind: "color" | "textStyle", id: string): number {
  let count = 0;
  walkProjectNodes(doc, (node) => {
    const refs = nodeReferences(node);
    const list = kind === "color" ? refs.colorTokenIds : refs.textStyleTokenIds;
    if (list.includes(id)) count += 1;
  });
  if (kind === "color") {
    count += doc.components.reduce((n, c) => n + (c.variants ?? []).filter((v) => overrideColorRefs(v.values).includes(id)).length, 0);
    count += doc.theme.textStyles.filter((t) => t.style.color && "tokenId" in t.style.color && t.style.color.tokenId === id).length;
  }
  return count;
}

const cleanName = (name: string) => name.trim();

export function addColorToken(doc: ProjectDocument, args: { name: string; value: string }): CommandResult {
  const name = cleanName(args.name);
  if (!name) return fail("invalid-props", "Token name cannot be empty");
  if (!hexColorSchema.safeParse(args.value).success) return fail("invalid-props", "Use #RRGGBB or #AARRGGBB");
  const id = createId("token");
  return succeed(produce(doc, (d) => void d.theme.colors.push({ id, name, value: args.value.toUpperCase() })), { label: "Add color token" });
}

export function updateColorToken(doc: ProjectDocument, id: string, patch: { name?: string; value?: string }): CommandResult {
  if (!doc.theme.colors.some((t) => t.id === id)) return fail("not-found", "Color token not found");
  if (patch.name !== undefined && !cleanName(patch.name)) return fail("invalid-props", "Token name cannot be empty");
  if (patch.value !== undefined && !hexColorSchema.safeParse(patch.value).success) return fail("invalid-props", "Use #RRGGBB or #AARRGGBB");
  const next = produce(doc, (d) => {
    const t = d.theme.colors.find((x) => x.id === id);
    if (!t) return;
    if (patch.name !== undefined) t.name = cleanName(patch.name);
    if (patch.value !== undefined) t.value = patch.value.toUpperCase();
  });
  return succeed(next, { label: patch.name !== undefined ? "Rename color token" : "Edit color token", coalesceKey: `ctoken:${id}` });
}

export function deleteColorToken(doc: ProjectDocument, id: string): CommandResult {
  if (!doc.theme.colors.some((t) => t.id === id)) return fail("not-found", "Color token not found");
  const used = countUsages(doc, "color", id);
  if (used > 0) return fail("invalid-reference", `Token is used by ${used} item${used === 1 ? "" : "s"}; remove those references first`);
  return succeed(produce(doc, (d) => void (d.theme.colors = d.theme.colors.filter((t) => t.id !== id))), { label: "Delete color token" });
}

export function addTextStyleToken(doc: ProjectDocument, args: { name: string; style?: TextStyleToken["style"] }): CommandResult {
  const name = cleanName(args.name);
  if (!name) return fail("invalid-props", "Token name cannot be empty");
  const style = args.style ?? { fontSize: 16, fontWeight: 400 };
  const parsed = textStyleSchema.omit({ tokenId: true }).safeParse(style);
  if (!parsed.success) return fail("invalid-props", parsed.error.issues[0]?.message ?? "Invalid style");
  const id = createId("token");
  return succeed(produce(doc, (d) => void d.theme.textStyles.push({ id, name, style: parsed.data })), { label: "Add text style token" });
}

export function updateTextStyleToken(
  doc: ProjectDocument,
  id: string,
  patch: { name?: string; style?: TextStyleToken["style"] },
): CommandResult {
  if (!doc.theme.textStyles.some((t) => t.id === id)) return fail("not-found", "Text style token not found");
  if (patch.name !== undefined && !cleanName(patch.name)) return fail("invalid-props", "Token name cannot be empty");
  let style: TextStyleToken["style"] | undefined;
  if (patch.style) {
    const parsed = textStyleSchema.omit({ tokenId: true }).safeParse(patch.style);
    if (!parsed.success) return fail("invalid-props", parsed.error.issues[0]?.message ?? "Invalid style");
    const c = parsed.data.color;
    if (c && "role" in c) return fail("invalid-props", "Theme text styles are constants: use a custom color or a color token, not a theme color role");
    if (c && "tokenId" in c && !doc.theme.colors.some((t) => t.id === c.tokenId)) return fail("invalid-reference", "Unknown color token");
    style = parsed.data;
  }
  const next = produce(doc, (d) => {
    const t = d.theme.textStyles.find((x) => x.id === id);
    if (!t) return;
    if (patch.name !== undefined) t.name = cleanName(patch.name);
    if (style) t.style = style;
  });
  return succeed(next, { label: "Edit text style token", coalesceKey: `ttoken:${id}` });
}

export function deleteTextStyleToken(doc: ProjectDocument, id: string): CommandResult {
  if (!doc.theme.textStyles.some((t) => t.id === id)) return fail("not-found", "Text style token not found");
  const used = countUsages(doc, "textStyle", id);
  if (used > 0) return fail("invalid-reference", `Token is used by ${used} widget${used === 1 ? "" : "s"}; remove those references first`);
  return succeed(produce(doc, (d) => void (d.theme.textStyles = d.theme.textStyles.filter((t) => t.id !== id))), { label: "Delete text style token" });
}

export const DEFAULT_APP_THEME: AppTheme = { seedColor: "#6750A4", themeMode: "system", useMaterial3: true };

/** Sets (merges `patch` into) the app-level Material theme, or removes it with `null`. */
export function setAppTheme(doc: ProjectDocument, patch: Partial<AppTheme> | null): CommandResult {
  if (patch === null) {
    if (!doc.theme.app) return fail("invalid-props", "The project has no app theme");
    return succeed(produce(doc, (d) => void delete d.theme.app), { label: "Remove app theme" });
  }
  const merged = { ...(doc.theme.app ?? DEFAULT_APP_THEME), ...patch };
  if (merged.fontFamily !== undefined && merged.fontFamily.trim() === "") delete merged.fontFamily;
  if (merged.seedColor) merged.seedColor = merged.seedColor.toUpperCase();
  const parsed = appThemeSchema.safeParse(merged);
  if (!parsed.success) return fail("invalid-props", parsed.error.issues[0]?.message ?? "Invalid app theme");
  return succeed(produce(doc, (d) => void (d.theme.app = parsed.data)), { label: "Edit app theme", coalesceKey: "app-theme" });
}
