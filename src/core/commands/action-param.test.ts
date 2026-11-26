import { describe, expect, it } from "vitest";
import { generateDart } from "@/core/codegen";
import { findNode, locateNodeInProject, parseProject, validateInvariants, type ProjectDocument } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { exposeComponentProp, setInstanceOverride, setVariantValue } from "./component-commands";
import { deleteScreen } from "./screen-commands";
import { setNodeProp } from "./node-commands";

const doc = createShowcaseProject();
const ok = (r: { ok: boolean } & Record<string, unknown>): ProjectDocument => {
  if (!r.ok) throw new Error(String((r.error as { message: string }).message));
  return r.doc as ProjectDocument;
};
const src = (d = doc, path = "lib/shared/widgets/product_card.dart") => generateDart(d).files.find((f) => f.path === path)?.content ?? "";

describe("action parameters", () => {
  it("the showcase with an action parameter is valid and round-trips", () => {
    expect(validateInvariants(doc)).toEqual([]);
    expect(parseProject(JSON.parse(JSON.stringify(doc))).ok).toBe(true);
  });

  it("exports a nullable typed callback, keeps the definition's action as the fallback, and never shadows a stub", () => {
    const card = src();
    expect(card).toContain("final VoidCallback? onBuy2;"); // `onBuy` is also the name of the stub function
    expect(card).toContain("this.onBuy2,"); // no default: it would need `context`
    expect(card).toContain("onPressed: buyEnabled ? onBuy2 ?? (() => onBuy(ref)) : null");
    expect(generateDart(doc).diagnostics).toEqual([]);
  });

  it("instances pass a closure with navigation, or one that calls the function, and nothing otherwise", () => {
    const screen = src(doc, "lib/features/showcase/presentation/showcase_screen.dart").replace(/\s+/g, " ");
    expect(screen).toContain("onBuy2: () => context.push('/details')");
    expect(screen).toContain("ProductCard()"); // default instance: the component's own action runs
    const withCall = ok(setInstanceOverride(doc, "s-inst-default", "onBuy", { type: "call", name: "onOther" }));
    expect(src(withCall, "lib/features/showcase/presentation/showcase_screen.dart")).toContain("onBuy2: () => onOther(ref)");
    expect(src(withCall, "lib/features/showcase/application/showcase_actions.dart")).toContain("void onOther(WidgetRef ref) {");
  });

  it("an exposed Slider/TextField callback gets the matching ValueChanged type", () => {
    const withSlider = structuredClone(doc);
    const component = withSlider.components[0];
    component.root.children[0].children.push({ id: "pc-slider", type: "Slider", props: { value: 0.5, min: 0, max: 1, enabled: true, onChanged: { type: "call", name: "onSlide" } }, children: [] });
    const exposed = ok(exposeComponentProp(withSlider, component.id, { nodeId: "pc-slider", prop: "onChanged", key: "slide" }));
    expect(src(exposed)).toContain("final ValueChanged<double>? slide;");
    expect(src(exposed)).toContain("onChanged: slide ?? ((value) => onSlide(ref, value))");
  });

  it("validates action overrides like any prop (shape, screen exists) and clears them with the screen", () => {
    expect(setInstanceOverride(doc, "s-inst-default", "onBuy", { type: "call", name: "Bad Name" }).ok).toBe(false);
    expect(setInstanceOverride(doc, "s-inst-default", "onBuy", { type: "navigate", screenId: "nope", mode: "push" }).ok).toBe(false);
    const removed = ok(deleteScreen(doc, "scr_details"));
    const inst = locateNodeInProject(removed, "s-inst-danger")?.node;
    expect(inst?.type === "ComponentInstance" && inst.props.overrides.onBuy).toBeUndefined();
    expect(validateInvariants(removed)).toEqual([]);
  });

  it("flags an imported instance that navigates to a missing screen through an override", () => {
    const broken = structuredClone(doc);
    broken.screens = broken.screens.filter((s) => s.id !== "scr_details");
    expect(validateInvariants(broken).some((i) => i.message.includes("unknown screen"))).toBe(true);
  });

  it("variants cannot set action parameters", () => {
    expect(setVariantValue(doc, "cmp_product", "danger", "onBuy", { type: "back" }).ok).toBe(false);
    const broken = structuredClone(doc);
    const variant = broken.components[0].variants?.[0];
    if (variant) variant.values.onBuy = { type: "back" };
    expect(validateInvariants(broken).some((i) => i.message.includes("action parameters"))).toBe(true);
  });

  it("an action prop cannot be exposed while unset, and clearing an exposed action is refused", () => {
    const button = findNode(doc.components[0].root, "pc-buy");
    expect(button?.type === "Button" && button.props.onPressed?.type).toBe("call");
    expect(setNodeProp(doc, "pc-buy", "onPressed", undefined).ok).toBe(false); // it is a parameter
  });
});
