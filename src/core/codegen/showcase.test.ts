import { describe, expect, it } from "vitest";
import { parseProject, serializeProject, type ProjectDocument } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { generateDart } from "./generate";

const file = (doc: ProjectDocument, path: string) => generateDart(doc).files.find((f) => f.path === path)?.content ?? "";

describe("showcase project", () => {
  it("is a valid document that survives a serialize/parse round trip", () => {
    const parsed = parseProject(JSON.parse(JSON.stringify(createShowcaseProject())));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error(parsed.errors.map((e) => `${e.path}: ${e.message}`).join("\n"));
    expect(parseProject(JSON.parse(JSON.stringify(serializeProject(parsed.value)))).ok).toBe(true);
  });

  it("generates without diagnostics and is deterministic", () => {
    const doc = createShowcaseProject();
    const first = generateDart(doc);
    expect(first.diagnostics).toEqual([]);
    expect(generateDart(doc)).toEqual(first);
  });

  it("matches the golden screen and component files", async () => {
    const doc = createShowcaseProject();
    await expect(file(doc, "lib/features/showcase/presentation/showcase_screen.dart")).toMatchFileSnapshot("./__golden__/showcase_screen.dart");
    await expect(file(doc, "lib/shared/widgets/product_card.dart")).toMatchFileSnapshot("./__golden__/product_card.dart");
    await expect(file(doc, "lib/shared/widgets/info_panel.dart")).toMatchFileSnapshot("./__golden__/info_panel.dart");
    await expect(file(doc, "lib/shared/widgets/frame.dart")).toMatchFileSnapshot("./__golden__/frame.dart");
    await expect(file(doc, "lib/features/product/presentation/product_screen.dart")).toMatchFileSnapshot("./__golden__/product_screen.dart");
    await expect(file(doc, "lib/features/details/presentation/details_screen.dart")).toMatchFileSnapshot("./__golden__/details_screen.dart");
    await expect(file(doc, "lib/core/router/app_router.dart")).toMatchFileSnapshot("./__golden__/app_router.dart");
    await expect(file(doc, "lib/core/theme/app_theme.dart")).toMatchFileSnapshot("./__golden__/app_theme.dart");
    await expect(file(doc, "lib/app.dart")).toMatchFileSnapshot("./__golden__/app.dart");
    await expect(file(doc, "lib/features/showcase/application/showcase_actions.dart")).toMatchFileSnapshot("./__golden__/showcase_actions.dart");
    await expect(file(doc, "lib/shared/actions/shared_actions.dart")).toMatchFileSnapshot("./__golden__/shared_actions.dart");
    await expect(file(doc, "flutter_ui_studio_manifest.json")).toMatchFileSnapshot("./__golden__/showcase_manifest.json");
  });

  it("emits a component class with typed, defaulted constructor parameters", () => {
    const src = file(createShowcaseProject(), "lib/shared/widgets/product_card.dart");
    expect(src).toContain("class ProductCard extends ConsumerWidget");
    expect(src).toContain("this.title = 'Product'");
    expect(src).toContain("final String title;");
    expect(src).toContain("final double priceSize;");
    expect(src).toContain("final Color background;");
    expect(src).toContain("final EdgeInsets inset;");
    expect(src).toContain("final bool buyEnabled;");
    expect(src).toContain("final int maxLines;"); // integer controls become int
    expect(src).toContain("final double width;");
    // The body uses the parameters, not the literal defaults.
    expect(src).toContain("Text(title,");
    expect(src).toContain("onPressed: buyEnabled ?");
    expect(src).toContain("maxLines: maxLines");
  });

  it("passes only the overridden parameters at the call site", () => {
    const src = file(createShowcaseProject(), "lib/features/showcase/presentation/showcase_screen.dart");
    expect(src).toContain("import '../../../shared/widgets/product_card.dart';");
    expect(src).toContain("title: 'Headphones'");
    expect(src).toContain("background: AppColors.surface");
    expect(src).toContain("width: double.infinity");
    expect(src).toContain("ProductCard()"); // an instance without overrides uses the defaults
  });

  it("keeps escaped user text in parameters safe", () => {
    const doc = createShowcaseProject();
    const inst = doc.screens[0].root.children.find((c) => c.id === "s-inst");
    if (!inst || inst.type !== "ComponentInstance") throw new Error("missing instance");
    inst.props.overrides.title = "it's ${evil}";
    expect(file(doc, "lib/features/showcase/presentation/showcase_screen.dart")).toContain("title: 'it\\'s \\${evil}'");
  });

  it("reports a missing component instead of emitting broken Dart", () => {
    const doc = createShowcaseProject();
    doc.components = [];
    const result = generateDart(doc);
    expect(result.diagnostics.some((d) => d.code === "codegen/missing-component")).toBe(true);
  });

  it("names colliding components uniquely", () => {
    const doc = createShowcaseProject();
    doc.components.push({ ...structuredClone(doc.components[0]), id: "cmp_2", exposedProps: [], root: { ...structuredClone(doc.components[0].root), id: "pc2-root", children: [] } });
    const paths = generateDart(doc).files.map((f) => f.path);
    expect(paths).toContain("lib/shared/widgets/product_card.dart");
    expect(paths).toContain("lib/shared/widgets/product_card2.dart");
  });
});
