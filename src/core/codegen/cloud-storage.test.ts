import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createStarterProject } from "@/core/document/factory";
import { stepsToFlow } from "@/core/document/flow-model";
import { parseProject } from "@/core/document/validate";
import { generateDart } from "./generate";

const project = () => {
  const doc = createStarterProject("Cloud", "blank");
  doc.connections = [{ id: "fb1", name: "firebase", kind: "firebase", baseUrl: "https://firebase.google.com", headers: [], endpoints: [] }];
  doc.state!.variables.push({ id: "vToken", name: "token", type: "string", initial: "", scope: { type: "app" } });
  doc.state!.variables.push({ id: "vText", name: "text", type: "string", initial: "", scope: { type: "app" } });
  doc.screens[0].scaffold = {
    onLoad: stepsToFlow([
      { type: "fcm", op: "token", variableId: "vToken" },
      { type: "fileStorage", op: "save", filename: { type: "value", value: "notes.txt" }, data: { type: "value", value: "hello" } },
      { type: "fileStorage", op: "load", filename: { type: "value", value: "notes.txt" }, variableId: "vText" },
    ]),
  };
  const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.value;
};

describe("FCM and file storage codegen", () => {
  const result = generateDart(project(), { project: true });
  const files = Object.fromEntries(result.files.map((f) => [f.path, f.content]));
  const home = Object.entries(files).find(([p]) => p.includes("home"))?.[1] ?? "";
  const all = Object.values(files).join("\n");

  it("dumps the project when CLOUD_DIR is set", () => {
    const out = process.env.CLOUD_DIR;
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

  it("emits FCM token and local file calls with the right packages", () => {
    expect(home).toContain("FirebaseMessaging.instance.getToken()");
    expect(home).toContain("writeAsString('hello')");
    expect(home).toContain("readAsString()");
    expect(all).toContain("firebase_messaging");
    expect(all).toContain("path_provider");
  });
});
