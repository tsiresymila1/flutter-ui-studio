import { describe, expect, it } from "vitest";
import { addCustomWidget, createCustomWidgetNode, deleteCustomWidget, insertNode, setScaffoldPart, updateCustomWidget } from "@/core/commands";
import { WIDGET_TEMPLATES, createProject, customPropsError, customValueFits, getCustomWidget, stepsToFlow, templateDefinition, validateInvariants, type ProjectDocument, type WidgetNode } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const files = (doc: ProjectDocument) => Object.fromEntries(generateDart(doc, { project: true }).files.map((f) => [f.path, f.content]));

describe("custom widget props for external packages", () => {
  it("validates asset and select props, including raw Dart tokens and option defaults", () => {
    expect(customPropsError([
      { key: "poster", type: "asset" },
      { key: "mode", type: "select", options: [{ value: "PlayerMode.mediaPlayer" }], raw: true },
      { key: "fit", type: "select", options: [{ value: "cover" }, { value: "contain" }], default: "cover" },
    ])).toBeNull();
    expect(customPropsError([{ key: "mode", type: "select", options: [] }])).toContain("at least one option");
    expect(customPropsError([{ key: "mode", type: "select", options: [{ value: "a(); bad()" }], raw: true }])).toContain("Dart token");
    expect(customPropsError([{ key: "mode", type: "select", options: [{ value: "a" }, { value: "a" }] }])).toContain("listed twice");
    expect(customPropsError([{ key: "mode", type: "select", options: [{ value: "a" }], default: "b" }])).toContain("valid select");
    expect(customPropsError([{ key: "poster", type: "asset", options: [{ value: "a" }] }])).toContain("only for select");
    expect(customPropsError([{ key: "onTap", type: "action", default: { type: "back" } }])).toContain("no default");
    expect(customValueFits({ key: "onTap", type: "action" }, { type: "back" })).toBe(true);
    expect(customValueFits({ key: "onTap", type: "action" }, "back")).toBe(false);
  });

  it("passes a flow action as a VoidCallback to the custom widget", () => {
    let doc = createProject("Actions");
    doc = ok(addCustomWidget(doc, {
      name: "TapCard",
      props: [{ key: "onTap", type: "action" }],
      body: "return GestureDetector(onTap: onTap, child: const SizedBox());",
    }));
    const def = getCustomWidget(doc, doc.customWidgets![0].id)!;
    const node = {
      ...createCustomWidgetNode(def),
      props: { widgetId: def.id, values: { onTap: stepsToFlow([{ type: "snackbar", message: "Tapped" }]) } },
    } as WidgetNode;
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node }));
    const f = files(doc);
    const screen = f["lib/features/home/presentation/home_screen.dart"];
    expect(screen).toContain("onTap: () => _flow1(context)");
    expect(screen).toContain("showSnackBar(SnackBar(content: Text('Tapped')))");
    const widget = f["lib/shared/widgets/custom/tap_card.dart"];
    expect(widget).toContain("final VoidCallback onTap;");
    expect(widget).toContain("void _studioNoop() {}");
    expect(widget).toContain("this.onTap = _studioNoop,");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("exports an asset path and an enum token, and declares the package from the imports", () => {
    let doc = createProject("Media");
    doc = { ...doc, assets: [...doc.assets, { id: "poster-asset", name: "poster", mimeType: "image/png", byteSize: 1024 }] };
    doc = ok(addCustomWidget(doc, {
      name: "AudioCard",
      props: [
        { key: "poster", type: "asset" },
        { key: "mode", type: "select", options: [{ value: "PlayerMode.mediaPlayer" }, { value: "PlayerMode.audioSource" }], raw: true },
        { key: "fit", type: "select", options: [{ value: "cover" }, { value: "contain" }], default: "cover" },
      ],
      body: "return const SizedBox();",
    }));
    const def = getCustomWidget(doc, doc.customWidgets![0].id)!;
    doc = ok(updateCustomWidget(doc, def.id, { imports: ["package:audioplayers/audioplayers.dart"] }));
    const node = {
      ...createCustomWidgetNode(def),
      props: { widgetId: def.id, values: { poster: "poster-asset", mode: "PlayerMode.audioSource" } },
    } as WidgetNode;
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node }));

    const f = files(doc);
    const screen = f["lib/features/home/presentation/home_screen.dart"];
    expect(screen).toContain("import 'package:audioplayers/audioplayers.dart';");
    expect(screen).toContain("poster: 'assets/images/poster.png'");
    expect(screen).toContain("mode: PlayerMode.audioSource");
    expect(f["lib/shared/widgets/custom/audio_card.dart"]).toContain("import 'package:audioplayers/audioplayers.dart';");
    expect(f["lib/shared/widgets/custom/audio_card.dart"]).toContain("this.fit = 'cover'");
    expect(f["pubspec.yaml"]).toContain("audioplayers:");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("exports nullable props with null defaults and null instance values", () => {
    let doc = createProject("Nullables");
    doc = ok(addCustomWidget(doc, {
      name: "NullableCard",
      props: [{ key: "title", type: "string", nullable: true }, { key: "onTap", type: "action", nullable: true }],
      body: "return const SizedBox();",
    }));
    const def = getCustomWidget(doc, doc.customWidgets![0].id)!;
    const node = { ...createCustomWidgetNode(def), props: { widgetId: def.id, values: { title: null, onTap: null } } } as WidgetNode;
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node }));
    const f = files(doc);
    const widget = f["lib/shared/widgets/custom/nullable_card.dart"];
    expect(widget).toContain("final String? title;");
    expect(widget).toContain("this.title = null,");
    expect(widget).toContain("final VoidCallback? onTap;");
    expect(widget).toContain("this.onTap = null,");
    const screen = f["lib/features/home/presentation/home_screen.dart"];
    expect(screen).toContain("title: null");
    expect(screen).toContain("onTap: null");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("exports the packaged widget templates with their imports and bodies", () => {
    let doc = createProject("Templates");
    for (const template of WIDGET_TEMPLATES) {
      const def = templateDefinition(template);
      doc = ok(addCustomWidget(doc, { name: template.title.replace(/[^A-Za-z0-9]/g, ""), props: def.props, body: def.body }));
      const created = doc.customWidgets?.[doc.customWidgets.length - 1];
      if (!created) throw new Error("template widget was not added");
      if (def.imports) doc = ok(updateCustomWidget(doc, created.id, { imports: def.imports }));
    }
    const all = Object.values(files(doc)).join("\n");
    expect(all).toContain("package:audioplayers/audioplayers.dart");
    expect(all).toContain("package:carousel_slider/carousel_slider.dart");
    expect(all).toContain("CarouselSlider(");
    expect(all).toContain("NavigationBar(");
    expect(generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("diagnoses an asset that no longer exists instead of crashing", () => {
    let doc = createProject("Media");
    doc = ok(addCustomWidget(doc, { name: "Poster", props: [{ key: "poster", type: "asset" }] }));
    const def = getCustomWidget(doc, doc.customWidgets![0].id)!;
    const node = {
      ...createCustomWidgetNode(def),
      props: { widgetId: def.id, values: { poster: "missing-asset" } },
    } as WidgetNode;
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node }));
    const diagnostics = generateDart(doc, { project: true }).diagnostics.filter((d) => d.severity === "error" && d.code === "codegen/missing-asset");
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(diagnostics[0].message).toContain("poster");
  });
});

describe("custom bottom bar", () => {
  const withBar = () => {
    let doc = createProject("Bar");
    doc = ok(addCustomWidget(doc, {
      name: "FancyBar",
      props: [
        { key: "label", type: "string" },
        { key: "mode", type: "select", options: [{ value: "BarMode.compact" }, { value: "BarMode.extended" }], raw: true },
      ],
    }));
    const def = getCustomWidget(doc, doc.customWidgets![0].id)!;
    doc = ok(setScaffoldPart(doc, doc.screens[0].id, "customBottomBar", { widgetId: def.id, values: { label: "Home", mode: "BarMode.extended" } }));
    return doc;
  };

  it("exports the custom widget in the bottomNavigationBar slot", () => {
    const doc = withBar();
    const screen = files(doc)["lib/features/home/presentation/home_screen.dart"];
    expect(screen).toContain("bottomNavigationBar: FancyBar(");
    expect(screen).toContain("label: 'Home'");
    expect(screen).toContain("mode: BarMode.extended");
    expect(validateInvariants(doc)).toEqual([]);
  });

  it("refuses a second bottom slot and refuses to delete a bar that is in use", () => {
    const doc = withBar();
    const id = doc.customWidgets![0].id;
    expect(deleteCustomWidget(doc, id)).toMatchObject({ ok: false });
    const both = setScaffoldPart(doc, doc.screens[0].id, "bottomNav", { items: [{ icon: "home", label: "Home" }, { icon: "search", label: "Search" }], selectedIndex: 0 });
    expect(both.ok).toBe(false);
  });

  it("diagnoses a missing custom widget instead of crashing", () => {
    let doc = createProject("Bar");
    doc = ok(setScaffoldPart(doc, doc.screens[0].id, "customBottomBar", { widgetId: "gone", values: {} }));
    const result = generateDart(doc, { project: true });
    expect(result.diagnostics.some((d) => d.severity === "warning" && d.code === "codegen/missing-custom-widget")).toBe(true);
  });
});
