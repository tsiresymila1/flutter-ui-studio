import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { generateDart } from "./generate";
import { createStarterProject } from "@/core/document/factory";
import { stepsToFlow } from "@/core/document/flow-model";
import { parseProject } from "@/core/document/validate";
import type { ProjectDocument } from "@/core/document/types";

const project = (): ProjectDocument => {
  const doc = createStarterProject("Firebase", "blank");
  doc.connections = [{ id: "fb1", name: "firebase", kind: "firebase", baseUrl: "https://firebase.google.com", headers: [], endpoints: [] }];
  doc.state!.variables.push({ id: "vRows", name: "rows", type: "json", initial: "[]", scope: { type: "app" } });
  doc.screens[0].scaffold = {
    onLoad: stepsToFlow([
      { type: "firebaseAuth", op: "signIn", email: { type: "value", value: "a@b.com" }, password: { type: "value", value: "pw123" } },
      { type: "firestore", op: "get", collection: "tasks", variableId: "vRows" },
    ]),
  };
  const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.value;
};

describe("Firebase backend codegen", () => {
  const result = generateDart(project(), { project: true });
  const files = Object.fromEntries(result.files.map((f) => [f.path, f.content]));
  const all = Object.values(files).join("\n");

  it("dumps the project when FIREBASE_DIR is set", () => {
    const out = process.env.FIREBASE_DIR;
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

  it("generates Firebase init from dart-defines (never project secrets)", () => {
    expect(files["lib/shared/firebase.dart"]).toContain("Firebase.initializeApp");
    expect(files["lib/shared/firebase.dart"]).toContain("String.fromEnvironment('FIREBASE_API_KEY')");
    expect(files["lib/main.dart"]).toContain("initStudioFirebase()");
  });

  it("generates auth and Firestore reads", () => {
    expect(all).toContain("FirebaseAuth.instance.signInWithEmailAndPassword");
    expect(all).toContain("FirebaseFirestore.instance.collection('tasks')");
    expect(all).toContain("firebase_auth");
    expect(all).toContain("cloud_firestore");
  });
});
