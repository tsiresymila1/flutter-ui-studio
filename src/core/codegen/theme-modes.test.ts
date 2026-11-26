import { describe, expect, it } from "vitest";
import { addColorToken, addVariable, setAppTheme, updateColorToken, updateTextStyleToken, addTextStyleToken, deleteVariable, insertNode } from "@/core/commands";
import { canvasScheme } from "@/core/theme";
import { createProject, createWidgetNode, resolveColorHex, validateInvariants, type ProjectDocument, type WidgetNode } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const file = (doc: ProjectDocument, path: string) => generateDart(doc, { project: true }).files.find((f) => f.path === path)?.content ?? "";

describe("light and dark theme", () => {
  const themed = () => ok(setAppTheme(createProject("Modes"), { seedColor: "#6750A4", lightOverrides: { primary: "#112233" }, dark: { seedColor: "#00AA55", overrides: { surface: "#101010" } } }));

  it("paints the canvas with the seed of the shown mode plus that mode's overrides", () => {
    const app = themed().theme.app;
    expect(canvasScheme(app, "light").primary).toBe("#112233");
    expect(canvasScheme(app, "light").surface).not.toBe("#101010");
    expect(canvasScheme(app, "dark").surface).toBe("#101010");
    expect(canvasScheme(app, "dark").primary).not.toBe("#112233"); // overrides do not cross modes
    expect(canvasScheme(app, "dark").isDark).toBe(true);
    // Dark with no own seed uses the light seed.
    expect(canvasScheme({ ...app!, dark: undefined }, "dark")).toEqual(canvasScheme({ ...app!, dark: undefined }, "dark"));
  });

  it("exports a seed and overrides per mode", () => {
    const theme = file(themed(), "lib/core/theme/app_theme.dart");
    expect(theme).toContain("static const Color darkSeedColor = Color(0xFF00AA55);");
    expect(theme).toContain("ColorScheme.fromSeed(seedColor: seedColor, brightness: Brightness.light).copyWith(primary: Color(0xFF112233))");
    expect(theme).toContain("ColorScheme.fromSeed(seedColor: darkSeedColor, brightness: Brightness.dark).copyWith(surface: Color(0xFF101010))");
  });

  it("drops empty overrides and an empty dark section", () => {
    const doc = ok(setAppTheme(themed(), { lightOverrides: {}, dark: { overrides: {} } }));
    expect(doc.theme.app?.lightOverrides).toBeUndefined();
    expect(doc.theme.app?.dark).toBeUndefined();
  });
});

describe("tokens with a dark value", () => {
  const base = () => {
    let doc = ok(setAppTheme(createProject("Tokens"), {}));
    doc = ok(addColorToken(doc, { name: "Card", value: "#FFFFFF", darkValue: "#1E1E1E" }));
    return doc;
  };
  const tokenId = (d: ProjectDocument) => d.theme.colors[0].id;

  it("resolves to the dark value only when the canvas is dark", () => {
    const doc = base();
    const c = { tokenId: tokenId(doc) };
    expect(resolveColorHex(c, doc.theme, { isDark: false })).toBe("#FFFFFF");
    expect(resolveColorHex(c, doc.theme, { isDark: true })).toBe("#1E1E1E");
    expect(resolveColorHex(c, doc.theme)).toBe("#FFFFFF");
  });

  it("exports a context-reading getter and uses it where a widget needs the color", () => {
    let doc = base();
    const text = createWidgetNode("Text") as WidgetNode;
    (text as unknown as { props: Record<string, unknown> }).props.style = { color: { tokenId: tokenId(doc) } };
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: text }));
    const tokens = file(doc, "lib/core/theme/app_tokens.dart");
    expect(tokens).toContain("static Color card(BuildContext context) => Theme.of(context).brightness == Brightness.dark ? Color(0xFF1E1E1E) : Color(0xFFFFFFFF);");
    expect(file(doc, "lib/features/home/presentation/home_screen.dart")).toContain("AppColors.card(context)");
  });

  it("can be removed again, and cannot be used by a theme text style (those are constants)", () => {
    let doc = base();
    expect(ok(updateColorToken(doc, tokenId(doc), { darkValue: null })).theme.colors[0].darkValue).toBeUndefined();
    const plain = ok(addColorToken(doc, { name: "Plain", value: "#000000" }));
    doc = ok(addTextStyleToken(plain, { name: "Body" }));
    const style = doc.theme.textStyles[0].id;
    expect(updateTextStyleToken(doc, style, { style: { color: { tokenId: doc.theme.colors[0].id } } })).toMatchObject({ ok: false });
    const ok2 = ok(updateTextStyleToken(doc, style, { style: { color: { tokenId: doc.theme.colors[1].id } } }));
    expect(updateColorToken(ok2, doc.theme.colors[1].id, { darkValue: "#FFFFFF" })).toMatchObject({ ok: false });
  });
});

describe("dark mode variable", () => {
  const base = () => {
    let doc = ok(setAppTheme(createProject("Switch"), {}));
    doc = ok(addVariable(doc, { name: "darkMode", type: "bool", initial: false, persist: true }));
    return doc;
  };
  it("switches the exported themeMode from a global yes/no variable", () => {
    let doc = base();
    doc = ok(setAppTheme(doc, { themeModeVariableId: doc.state?.variables[0].id }));
    const app = file(doc, "lib/app.dart");
    expect(app).toContain("import 'shared/state/app_state.dart';");
    expect(app).toContain("child: Consumer(");
    expect(app).toContain("themeMode: ref.watch(darkModeProvider) ? ThemeMode.dark : ThemeMode.light,");
  });
  it("must be a global bool, and cannot be deleted while the theme uses it", () => {
    const doc = base();
    const textVar = ok(addVariable(doc, { name: "label", type: "string" }));
    expect(setAppTheme(textVar, { themeModeVariableId: textVar.state?.variables[1].id })).toMatchObject({ ok: false });
    const wired = ok(setAppTheme(doc, { themeModeVariableId: doc.state?.variables[0].id }));
    expect(deleteVariable(wired, wired.state?.variables[0].id ?? "")).toMatchObject({ ok: false });
    expect(validateInvariants({ ...wired, theme: { ...wired.theme, app: { ...wired.theme.app!, themeModeVariableId: "missing" } } }).length).toBeGreaterThan(0);
  });
});
