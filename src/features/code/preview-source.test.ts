import { describe, expect, it } from "vitest";
import { createSampleProject } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { PREVIEW_ASSET_BYTES_LIMIT, buildPreviewSource, mergeIntoSingleFile } from "./preview-source";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("preview source", () => {
  it("merges every file into one: one import block, no relative imports, one main()", () => {
    const { source } = buildPreviewSource(createShowcaseProject(), { asset_logo: PNG });
    expect(source.match(/^import '/gm)?.every((_, i, all) => i < all.length)).toBe(true);
    expect(source).not.toMatch(/^import '\.\.?\//m);
    expect(source.match(/^import 'package:flutter\/material.dart';/gm)).toHaveLength(1);
    expect(source.match(/^import 'package:go_router\/go_router.dart';/gm)).toHaveLength(1);
    expect(source).toContain("import 'dart:convert';");
    expect(source.match(/void main\(\)/g)).toHaveLength(1);
    expect(source).toContain("class ShowcaseScreen extends StatelessWidget");
    expect(source).toContain("class App extends StatelessWidget");
    // imports come first
    expect(source.indexOf("class ")).toBeGreaterThan(source.lastIndexOf("import '"));
  });

  it("renames per-file private row constants so screens cannot collide", () => {
    const files = [
      { path: "lib/screens/a_screen.dart", content: "import 'package:flutter/material.dart';\nconst _rows1 = [1];\nvar a = _rows1;\n" },
      { path: "lib/screens/b_screen.dart", content: "import 'package:flutter/material.dart';\nconst _rows1 = [2];\nvar b = _rows1;\n" },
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
