import { describe, expect, it } from "vitest";
import { generateDart } from "@/core/codegen";
import { expandInstances, findNode, locateNodeInProject, parseProject, validateInvariants, type ProjectDocument } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import {
  addComponentVariant,
  deleteComponentVariant,
  detachInstance,
  setInstanceOverride,
  setInstanceVariant,
  setVariantValue,
  unexposeComponentProp,
  updateComponentParam,
  updateComponentVariant,
} from "./component-commands";
import { deleteColorToken } from "./theme-commands";

const doc = createShowcaseProject();
const ok = (r: { ok: boolean } & Record<string, unknown>): ProjectDocument => {
  if (!r.ok) throw new Error(String((r.error as { message: string }).message));
  return r.doc as ProjectDocument;
};
const variants = (d: ProjectDocument) => d.components.find((c) => c.id === "cmp_product")?.variants ?? [];
const instanceProps = (d: ProjectDocument, id: string) => {
  const n = locateNodeInProject(d, id)?.node;
  return n?.type === "ComponentInstance" ? n.props : null;
};

describe("component variants", () => {
  it("the showcase with variants is valid and round-trips", () => {
    expect(validateInvariants(doc)).toEqual([]);
    expect(parseProject(JSON.parse(JSON.stringify(doc))).ok).toBe(true);
  });

  it("applies definition < variant < instance override when rendering", () => {
    const inst = findNode(doc.screens[0].root, "s-inst-danger");
    if (!inst) throw new Error("missing instance");
    const tree = expandInstances(doc, inst);
    const title = findNode(tree, "s-inst-danger::pc-title");
    const price = findNode(tree, "s-inst-danger::pc-price");
    const buy = findNode(tree, "s-inst-danger::pc-buy");
    expect(title?.type === "Text" && title.props.text).toBe("Danger zone"); // from the variant
    expect(price?.type === "Text" && price.props.text).toBe("$0.00"); // instance override wins
    expect(buy?.type === "Button" && buy.props.enabled).toBe(false); // variant
    const withTitle = ok(setInstanceOverride(doc, "s-inst-danger", "title", "Mine"));
    const t2 = findNode(expandInstances(withTitle, findNode(withTitle.screens[0].root, "s-inst-danger") ?? inst), "s-inst-danger::pc-title");
    expect(t2?.type === "Text" && t2.props.text).toBe("Mine");
  });

  it("adds variants with a unique lowerCamelCase Dart name, and renames them with their instances", () => {
    let d = ok(addComponentVariant(doc, "cmp_product", "Big Sale!"));
    expect(variants(d).map((v) => v.key)).toContain("bigSale");
    expect(addComponentVariant(d, "cmp_product", "big sale!").ok).toBe(false); // same label
    expect(addComponentVariant(d, "cmp_product", "Other", "Bad-Key").ok).toBe(false);
    expect(addComponentVariant(d, "cmp_product", "Child", "child").ok).toBe(false); // reserved
    d = ok(updateComponentVariant(d, "cmp_product", "danger", { key: "alert" }));
    expect(instanceProps(d, "s-inst-danger")?.variant).toBe("alert");
    expect(validateInvariants(d)).toEqual([]);
  });

  it("validates variant values like instance overrides, and refuses theme roles", () => {
    expect(setVariantValue(doc, "cmp_product", "danger", "maxLines", 0).ok).toBe(false);
    expect(setVariantValue(doc, "cmp_product", "danger", "ghost", 1).ok).toBe(false);
    expect(setVariantValue(doc, "cmp_product", "danger", "background", { role: "primary" }).ok).toBe(false);
    expect(setVariantValue(doc, "cmp_product", "danger", "background", { tokenId: "nope" }).ok).toBe(false);
    const cleared = ok(setVariantValue(doc, "cmp_product", "danger", "title", undefined));
    expect(variants(cleared)[0].values.title).toBeUndefined();
  });

  it("deleting a variant sends its instances back to the default; a variant pins color tokens", () => {
    const d = ok(deleteComponentVariant(doc, "cmp_product", "danger"));
    expect(instanceProps(d, "s-inst-danger")?.variant).toBeUndefined();
    expect(validateInvariants(d)).toEqual([]);
    const tokenVariant = ok(setVariantValue(doc, "cmp_product", "compact", "background", { tokenId: "tok_surface" }));
    const refused = deleteColorToken(tokenVariant, "tok_surface");
    expect(refused.ok).toBe(false);
  });

  it("an instance picks a variant by key; unknown keys are refused; import is checked", () => {
    expect(setInstanceVariant(doc, "s-inst-default", "nope").ok).toBe(false);
    expect(instanceProps(ok(setInstanceVariant(doc, "s-inst-default", "compact")), "s-inst-default")?.variant).toBe("compact");
    const broken = structuredClone(doc);
    const props = instanceProps(broken, "s-inst-danger");
    if (props) props.variant = "ghost";
    expect(validateInvariants(broken).some((i) => i.message.includes('no variant "ghost"'))).toBe(true);
  });

  it("removing or renaming a parameter updates the variants that set it", () => {
    const removed = ok(unexposeComponentProp(doc, "cmp_product", "title"));
    expect(variants(removed)[0].values.title).toBeUndefined();
    const renamed = ok(updateComponentParam(doc, "cmp_product", "title", { key: "heading" }));
    expect(variants(renamed)[0].values.heading).toBe("Danger zone");
    expect(validateInvariants(renamed)).toEqual([]);
  });

  it("detaching applies the variant's values", () => {
    const d = ok(detachInstance(doc, "s-inst-danger"));
    expect(JSON.stringify(d.screens[0].root)).toContain("Danger zone");
  });
});

describe("variant codegen", () => {
  const files = generateDart(doc);
  const src = (path: string) => files.files.find((f) => f.path === path)?.content ?? "";

  it("emits one named constructor per variant and instances call them", () => {
    const card = src("lib/shared/widgets/product_card.dart");
    expect(card).toContain("const ProductCard.danger({");
    expect(card).toContain("const ProductCard.compact({");
    expect(card).toContain("this.title = 'Danger zone'");
    expect(card).toContain("this.width = 160");
    expect(src("lib/features/showcase/presentation/showcase_screen.dart").replace(/\s+/g, " ")).toContain("ProductCard.danger( price: '\\$0.00', onBuy2: () => context.push('/details'), )");
    expect(files.diagnostics).toEqual([]);
    const manifest = JSON.parse(src("flutter_ui_studio_manifest.json"));
    expect(manifest.components[0].variants).toEqual([{ key: "danger", name: "Danger" }, { key: "compact", name: "Compact" }]);
  });
});
