import { describe, expect, it } from "vitest";
import { addVariable, insertNode } from "@/core/commands";
import { createProject, createSampleProject, createWidgetNode, type ProjectDocument, type WidgetNode } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { PREVIEW_ASSET_BYTES_LIMIT, buildPreviewSource, mergeIntoSingleFile, previewPubspec } from "./preview-source";
import { makeTar } from "./tar";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("preview project (DartPad archive)", () => {
  it("keeps go_router, loosens versions, drops dev dependencies and raises the SDK floor", () => {
    const { files } = buildPreviewSource(createShowcaseProject(), { asset_logo: PNG });
    const pubspec = files.find((f) => f.path === "pubspec.yaml")?.content ?? "";
    expect(pubspec).toContain("  go_router: any");
    expect(pubspec).toContain('sdk: ">=3.8.0 <4.0.0"');
    expect(pubspec).not.toMatch(/dev_dependencies|flutter_lints|\^\d/);
    expect(files.map((f) => f.path)).toContain("lib/main.dart");
    expect(files.every((f) => f.path === "pubspec.yaml" || f.path.startsWith("lib/"))).toBe(true);
  });

  it("lowers an older SDK floor (DartPad's wrapper needs Dart 3.7+)", () => {
    expect(previewPubspec('environment:\n  sdk: ">=3.0.0 <4.0.0"\n\ndependencies:\n  flutter:\n    sdk: flutter\n')).toContain('sdk: ">=3.8.0 <4.0.0"');
    expect(previewPubspec("dependencies:\n  flutter:\n    sdk: flutter\n")).toContain("    sdk: flutter");
  });

  it("writes a valid ustar archive", () => {
    const tar = makeTar([{ path: "lib/main.dart", content: "void main() {}\n" }]);
    expect(tar.length % 512).toBe(0);
    expect(new TextDecoder().decode(tar.subarray(0, 13))).toBe("lib/main.dart");
    expect(new TextDecoder().decode(tar.subarray(257, 262))).toBe("ustar");
    // checksum: header bytes with the checksum field as spaces
    const header = tar.slice(0, 512);
    const stored = parseInt(new TextDecoder().decode(header.subarray(148, 154)), 8);
    header.fill(0x20, 148, 156);
    expect(stored).toBe(header.reduce((a, b) => a + b, 0));
    expect(new TextDecoder().decode(tar.subarray(512, 527))).toBe("void main() {}\n");
  });
});

describe("preview with state", () => {
  function stateProject(): ProjectDocument {
    const ok = (r: unknown) => (r as { doc: ProjectDocument }).doc;
    let doc = ok(addVariable(createProject("Demo"), { name: "email", type: "string", initial: "" }));
    const n = createWidgetNode("TextField") as WidgetNode;
    const field = { ...n, props: { ...(n as { props: object }).props, valueVariable: doc.state?.variables[0].id } } as WidgetNode;
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: field }));
    return doc;
  }

  it("ships the state file and riverpod in the project archive, with a loosened pubspec", () => {
    const { files } = buildPreviewSource(stateProject());
    expect(files.map((f) => f.path)).toContain("lib/shared/state/app_state.dart");
    expect(files.find((f) => f.path === "pubspec.yaml")?.content).toContain("flutter_riverpod: any");
  });

  it("merges into one file with a single Riverpod import and the state before the screens", () => {
    const { source } = buildPreviewSource(stateProject());
    expect(source.match(/^import 'package:flutter_riverpod\/flutter_riverpod.dart';/gm)).toHaveLength(1);
    expect(source.indexOf("class EmailNotifier")).toBeLessThan(source.indexOf("class HomeScreen"));
    expect(source).toContain("return ProviderScope(");
    expect(source.match(/void main\(\)/g)).toHaveLength(1);
  });
});

describe("preview source", () => {
  it("merges every file into one: one import block, no relative imports, one main()", () => {
    const { source } = buildPreviewSource(createShowcaseProject(), { asset_logo: PNG });
    expect(source.match(/^import '/gm)?.every((_, i, all) => i < all.length)).toBe(true);
    expect(source).not.toMatch(/^import '\.\.?\//m);
    expect(source.match(/^import 'package:flutter\/material.dart';/gm)).toHaveLength(1);
    expect(source.match(/^import 'package:go_router\/go_router.dart';/gm)).toHaveLength(1);
    expect(source).toContain("import 'dart:convert';");
    expect(source.match(/void main\(\)/g)).toHaveLength(1);
    expect(source).toContain("class ShowcaseScreen extends ConsumerWidget");
    expect(source).toContain("class App extends StatelessWidget");
    // imports come first
    expect(source.indexOf("class ")).toBeGreaterThan(source.lastIndexOf("import '"));
  });

  it("renames per-file private row constants so screens cannot collide", () => {
    const files = [
      { path: "lib/features/a/presentation/a_screen.dart", content: "import 'package:flutter/material.dart';\nconst _rows1 = [1];\nvar a = _rows1;\n" },
      { path: "lib/features/b/presentation/b_screen.dart", content: "import 'package:flutter/material.dart';\nconst _rows1 = [2];\nvar b = _rows1;\n" },
    ];
    const merged = mergeIntoSingleFile(files);
    expect(merged).toContain("const _rows0_1 = [1];");
    expect(merged).toContain("const _rows1_1 = [2];");
    expect(merged).toContain("var b = _rows1_1;");
  });

  it("embeds images with Image.memory, and skips (placeholder) the ones over the limit or without bytes", () => {
    const doc = createShowcaseProject();
    expect(buildPreviewSource(doc, { asset_logo: PNG }).source.replace(/\s+/g, " ")).toContain(`Image.memory( base64Decode('${PNG}'),`);
    const huge = "A".repeat(Math.ceil((PREVIEW_ASSET_BYTES_LIMIT * 4) / 3) + 8);
    const tooBig = buildPreviewSource(doc, { asset_logo: huge });
    expect(tooBig.skippedAssets).toEqual(["Brand Logo.png"]);
    expect(tooBig.source).not.toContain("Image.memory");
    expect(tooBig.source).not.toContain("Image.asset"); // a missing asset would crash at run time
    expect(tooBig.source).toContain("Placeholder(");
    expect(buildPreviewSource(doc, {}).source).not.toContain("Image.asset");
  });

  it("works for a project with no router, theme or assets", () => {
    const { source, skippedAssets } = buildPreviewSource(createSampleProject());
    expect(skippedAssets).toEqual([]);
    expect(source).toContain("home: const HomeScreen()");
    expect(source).toContain("void main() => runApp(const App());");
  });
});
