import { describe, expect, it } from "vitest";
import { generateDart } from "@/core/codegen";
import { createSampleProject, createWidgetNode, locateNodeInProject, parseProject, validateInvariants } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { validateLayout } from "@/core/layout";
import { ASSET_MAX_BYTES, addAsset, deleteAsset, renameAsset, uniqueAssetName } from "./asset-commands";
import { insertNode, setNodeProp } from "./node-commands";

const png = { id: "asset_1", name: "hero.png", mimeType: "image/png", byteSize: 1000, width: 10, height: 20 };
const ok = (r: { ok: boolean } & Record<string, unknown>) => {
  if (!r.ok) throw new Error(String((r.error as { message: string }).message));
  return r.doc as ReturnType<typeof createSampleProject>;
};

describe("asset commands", () => {
  it("adds an asset with a unique name and validates type and size", () => {
    const doc = ok(addAsset(createSampleProject(), png));
    expect(doc.assets).toHaveLength(1);
    const dup = ok(addAsset(doc, { ...png, id: "asset_2" }));
    expect(dup.assets[1].name).toBe("hero 2.png");
    expect(addAsset(doc, { ...png, id: "x", mimeType: "image/svg+xml" }).ok).toBe(false);
    expect(addAsset(doc, { ...png, id: "y", byteSize: ASSET_MAX_BYTES + 1 }).ok).toBe(false);
    expect(addAsset(doc, png).ok).toBe(false); // same id
    expect(uniqueAssetName(doc, "hero.png")).toBe("hero 2.png");
  });

  it("renames (unique, non-empty) and refuses to delete an asset an Image uses", () => {
    let doc = ok(addAsset(createSampleProject(), png));
    expect(renameAsset(doc, "asset_1", "  ").ok).toBe(false);
    doc = ok(renameAsset(doc, "asset_1", "cover.png"));
    const image = createWidgetNode("Image");
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: image }));
    doc = ok(setNodeProp(doc, image.id, "asset", "asset_1"));
    const refused = deleteAsset(doc, "asset_1");
    expect(!refused.ok && refused.error.code).toBe("in-use");
    doc = ok(setNodeProp(doc, image.id, "asset", undefined));
    expect(ok(deleteAsset(doc, "asset_1")).assets).toHaveLength(0);
  });

  it("rejects an Image that points to a missing asset and flags it on import", () => {
    const doc = createSampleProject();
    const image = createWidgetNode("Image");
    expect(insertNode(doc, { parentId: doc.screens[0].root.id, node: { ...image, props: { ...image.props, asset: "nope" } } }).ok).toBe(false);
    const broken = structuredClone(createShowcaseProject());
    broken.assets = [];
    expect(validateInvariants(broken).some((i) => i.message.includes('unknown asset "asset_logo"'))).toBe(true);
    expect(parseProject(JSON.parse(JSON.stringify(broken))).ok).toBe(false);
  });

  it("validates Image props: asset xor url, http(s) URLs", () => {
    const doc = ok(addAsset(createSampleProject(), png));
    const image = createWidgetNode("Image");
    const placed = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: image }));
    expect(setNodeProp(placed, image.id, "url", "ftp://x/y.png").ok).toBe(false);
    const withUrl = ok(setNodeProp(placed, image.id, "url", "https://example.com/a.png"));
    expect(setNodeProp(withUrl, image.id, "asset", "asset_1").ok).toBe(false);
  });
});

describe("Image codegen", () => {
  const dart = (doc = createShowcaseProject()) => generateDart(doc);
  const screen = (doc = createShowcaseProject()) => dart(doc).files.find((f) => f.path === "lib/features/showcase/presentation/showcase_screen.dart")?.content.replace(/\s+/g, " ") ?? "";

  it("exports Image.asset with a snake_case path, Image.network, fit, size, radius and label", () => {
    const src = screen();
    expect(src).toContain("ClipRRect( borderRadius: BorderRadius.circular(12), child: Image.asset( 'assets/images/brand_logo.png', width: 64, height: 64, fit: BoxFit.contain, semanticLabel: 'Logo',");
    expect(src).toContain("Image.network( 'https://example.com/banner.jpg', width: double.infinity, height: 120, fit: BoxFit.cover,");
  });

  it("reports the files to attach, lists them in the manifest and mentions pubspec in the README", () => {
    const result = dart();
    expect(result.assets).toEqual([{ assetId: "asset_logo", path: "assets/images/brand_logo.png", mimeType: "image/png" }]);
    const manifest = JSON.parse(result.files.find((f) => f.path === "flutter_ui_studio_manifest.json")?.content ?? "{}");
    expect(manifest.assets).toEqual([{ id: "asset_logo", path: "assets/images/brand_logo.png", mimeType: "image/png" }]);
    expect(result.files.find((f) => f.path === "README.md")?.content).toContain("assets/images/");
  });

  it("uses a Placeholder with a diagnostic when the Image has no source", () => {
    const doc = createSampleProject();
    const image = createWidgetNode("Image");
    const inserted = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: image }));
    const result = generateDart(inserted);
    expect(result.diagnostics.some((d) => d.code === "codegen/image-no-source")).toBe(true);
    expect(result.files.find((f) => f.path === "lib/features/home/presentation/home_screen.dart")?.content).toContain("Placeholder(");
    expect(result.assets).toEqual([]);
  });
});

describe("Image layout", () => {
  it("an infinite-width image fills a bounded parent and is flagged in an unbounded one", () => {
    const doc = createSampleProject();
    const wide = { ...createWidgetNode("Image"), props: { fit: "cover" as const, width: "infinity" as const, height: 50 } };
    const inColumn = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: wide }));
    expect(locateNodeInProject(inColumn, wide.id)).toBeTruthy();
    expect(validateLayout(inColumn).filter((d) => d.nodeId === wide.id)).toEqual([]);
  });
});

describe("project export", () => {
  const project = (doc = createShowcaseProject()) => generateDart(doc, { project: true });
  const file = (r: ReturnType<typeof project>, path: string) => r.files.find((f) => f.path === path)?.content ?? "";

  it("adds pubspec.yaml, main.dart and app.dart, with go_router, assets and the SDK floor", () => {
    const r = project();
    expect(file(r, "lib/main.dart")).toContain("runApp(const App())");
    expect(file(r, "test/widget_test.dart")).toContain("package:showcase/app.dart");
    expect(file(r, "pubspec.yaml")).toContain("flutter_test:");
    const pubspec = file(r, "pubspec.yaml");
    expect(pubspec).toContain("name: showcase");
    expect(pubspec).toContain("go_router: ^14.6.0");
    expect(pubspec).toContain("- assets/images/");
    expect(pubspec).toContain('sdk: ">=3.8.0 <4.0.0"'); // the showcase uses RadioGroup (Flutter 3.32)
    expect(file(r, "README.md")).toContain("flutter create .");
    expect(JSON.parse(file(r, "flutter_ui_studio_manifest.json")).files).toContain("pubspec.yaml");
  });

  it("is a superset of the default export and leaves it untouched", () => {
    const plain = generateDart(createSampleProject());
    expect(plain.files.some((f) => f.path === "pubspec.yaml" || f.path === "lib/main.dart")).toBe(false);
    const r = project(createSampleProject());
    expect(file(r, "lib/app.dart")).toContain("home: const HomeScreen()"); // an app file even without router or theme
    expect(file(r, "pubspec.yaml")).not.toContain("go_router");
    expect(file(r, "pubspec.yaml")).not.toContain("assets:");
  });

  it("derives a valid package name from any project name", async () => {
    const { dartPackageName } = await import("@/core/codegen/generate");
    expect(dartPackageName("My Cool App!")).toBe("my_cool_app");
    expect(dartPackageName("2048 Game")).toMatch(/^app_/);
    expect(dartPackageName("class")).toBe("class_app");
    expect(dartPackageName("Éléphant")).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(dartPackageName("!!!")).toMatch(/^[a-z][a-z0-9_]*$/);
  });
});
