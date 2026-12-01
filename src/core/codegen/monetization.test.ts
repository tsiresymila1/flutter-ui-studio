import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createStarterProject } from "@/core/document/factory";
import { stepsToFlow } from "@/core/document/flow-model";
import { parseProject } from "@/core/document/validate";
import { generateDart } from "./generate";

const project = () => {
  const doc = createStarterProject("Monet", "blank");
  doc.connections = [{ id: "fb1", name: "firebase", kind: "firebase", baseUrl: "https://firebase.google.com", headers: [], endpoints: [] }];
  doc.state!.variables.push({ id: "vPrice", name: "price", type: "string", initial: "", scope: { type: "app" } });
  doc.screens[0].scaffold = {
    onLoad: stepsToFlow([
      { type: "analytics", eventName: "open" },
      { type: "adMob", format: "interstitial", adUnitId: "ca-app-pub-xxx/yyy" },
      { type: "iap", productId: "premium", variableId: "vPrice" },
    ]),
  };
  const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.value;
};

describe("monetization & analytics codegen", () => {
  const result = generateDart(project(), { project: true });
  const files = Object.fromEntries(result.files.map((f) => [f.path, f.content]));
  const home = Object.entries(files).find(([p]) => p.includes("home"))?.[1] ?? "";
  const all = Object.values(files).join("\n");

  it("dumps the project when MONET_DIR is set", () => {
    const out = process.env.MONET_DIR;
    if (!out) return;
    for (const file of result.files) {
      const target = join(out, file.path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, file.content);
    }
  });

  it("has no codegen errors", () => {
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("generates analytics, AdMob and IAP calls with their packages", () => {
    expect(home).toContain("FirebaseAnalytics.instance.logEvent");
    expect(home).toContain("MobileAds.instance.initialize()");
    expect(home).toContain("InterstitialAd.load");
    expect(home).toContain("InAppPurchase.instance.queryProductDetails");
    expect(all).toContain("firebase_analytics");
    expect(all).toContain("google_mobile_ads");
    expect(all).toContain("in_app_purchase");
  });
});
