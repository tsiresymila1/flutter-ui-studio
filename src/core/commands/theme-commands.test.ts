import { describe, expect, it } from "vitest";
import { createSampleProject, parseProject } from "@/core/document";
import { addColorToken, addTextStyleToken, deleteColorToken, deleteTextStyleToken, setAppTheme, setNodeProp, updateColorToken, updateTextStyleToken } from "./index";

describe("theme tokens", () => {
  it("adds, renames and edits tokens; updating a token needs no node changes", () => {
    const doc = createSampleProject();
    const added = addColorToken(doc, { name: "Accent", value: "#ff0000" });
    if (!added.ok) throw new Error("add failed");
    const id = added.doc.theme.colors.at(-1)?.id ?? "";
    const edited = updateColorToken(added.doc, id, { value: "#00ff00", name: "Green" });
    expect(edited.ok && edited.doc.theme.colors.at(-1)).toMatchObject({ name: "Green", value: "#00FF00" });
    expect(addColorToken(doc, { name: "", value: "#fff000" }).ok).toBe(false);
    expect(addColorToken(doc, { name: "Bad", value: "red" }).ok).toBe(false);
  });

  it("applies a token to a widget and resolves changes through the reference", () => {
    const doc = createSampleProject();
    const res = setNodeProp(doc, "node-icon", "color", { tokenId: "tok_primary" });
    if (!res.ok) throw new Error(res.error.message);
    const changed = updateColorToken(res.doc, "tok_primary", { value: "#112233" });
    if (!changed.ok) throw new Error("update failed");
    expect(parseProject(JSON.parse(JSON.stringify(changed.doc))).ok).toBe(true);
    expect(changed.doc.theme.colors[0].value).toBe("#112233");
    const icon = changed.doc.screens[0].root.children[2].children[0];
    expect(icon.type === "Icon" && icon.props.color).toEqual({ tokenId: "tok_primary" });
  });

  it("refuses to delete tokens that are still referenced", () => {
    const doc = createSampleProject(); // node-title references both tokens
    const c = deleteColorToken(doc, "tok_primary");
    expect(!c.ok && c.error.code).toBe("invalid-reference");
    const t = deleteTextStyleToken(doc, "tok_title");
    expect(!t.ok && t.error.code).toBe("invalid-reference");
  });

  it("deletes unreferenced tokens and manages text style tokens", () => {
    const doc = createSampleProject();
    const added = addTextStyleToken(doc, { name: "Caption", style: { fontSize: 12 } });
    if (!added.ok) throw new Error("add failed");
    const id = added.doc.theme.textStyles.at(-1)?.id ?? "";
    const upd = updateTextStyleToken(added.doc, id, { style: { fontSize: 13, fontWeight: 500 } });
    expect(upd.ok && upd.doc.theme.textStyles.at(-1)?.style).toEqual({ fontSize: 13, fontWeight: 500 });
    const del = deleteTextStyleToken(added.doc, id);
    expect(del.ok && del.doc.theme.textStyles).toHaveLength(1);
    expect(updateTextStyleToken(doc, "nope", { name: "x" }).ok).toBe(false);
  });
});

describe("setAppTheme", () => {
  it("creates the app theme from defaults and merges later patches", () => {
    const doc = createSampleProject();
    const created = setAppTheme(doc, { seedColor: "#00796b" });
    if (!created.ok) throw new Error(created.error.message);
    expect(created.doc.theme.app).toEqual({ seedColor: "#00796B", themeMode: "system", useMaterial3: true });
    const dark = setAppTheme(created.doc, { themeMode: "dark", fontFamily: "Inter" });
    if (!dark.ok) throw new Error(dark.error.message);
    expect(dark.doc.theme.app).toMatchObject({ seedColor: "#00796B", themeMode: "dark", fontFamily: "Inter" });
    const cleared = setAppTheme(dark.doc, { fontFamily: "  " });
    expect(cleared.ok && cleared.doc.theme.app?.fontFamily).toBeUndefined();
  });

  it("rejects invalid colors and removes the theme with null", () => {
    const doc = createSampleProject();
    expect(setAppTheme(doc, { seedColor: "red" }).ok).toBe(false);
    expect(setAppTheme(doc, null).ok).toBe(false); // nothing to remove
    const created = setAppTheme(doc, {});
    if (!created.ok) throw new Error(created.error.message);
    const removed = setAppTheme(created.doc, null);
    expect(removed.ok && removed.doc.theme.app).toBeUndefined();
  });
});
