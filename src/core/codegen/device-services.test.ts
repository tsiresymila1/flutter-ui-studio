import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createStarterProject } from "@/core/document/factory";
import { stepsToFlow } from "@/core/document/flow-model";
import { parseProject } from "@/core/document/validate";
import { generateDart } from "./generate";

const project = () => {
  const doc = createStarterProject("Device", "blank");
  doc.state!.variables.push({ id: "vPath", name: "imagePath", type: "string", initial: "", scope: { type: "app" } });
  doc.screens[0].scaffold = {
    onLoad: stepsToFlow([
      { type: "localNotification", title: { type: "value", value: "Hello" }, body: { type: "value", value: "From studio" } },
      { type: "permission", permission: "camera" },
      { type: "imagePicker", source: "gallery", variableId: "vPath" },
    ]),
  };
  const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.value;
};

describe("device services codegen", () => {
  const result = generateDart(project(), { project: true });
  const files = Object.fromEntries(result.files.map((f) => [f.path, f.content]));
  const home = Object.entries(files).find(([p]) => p.includes("home"))?.[1] ?? "";

  it("dumps the project when DEVICE_DIR is set", () => {
    const out = process.env.DEVICE_DIR;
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

  it("generates real notifications, permission and image picker calls", () => {
    expect(files["lib/shared/notifications.dart"]).toContain("showStudioNotification");
    expect(files["lib/main.dart"]).toContain("initStudioNotifications()");
    expect(home).toContain("showStudioNotification(");
    expect(home).toContain("Permission.camera.request()");
    expect(home).toContain("ImagePicker().pickImage");
    expect(Object.values(files).join("\n")).toContain("image_picker");
  });
});
