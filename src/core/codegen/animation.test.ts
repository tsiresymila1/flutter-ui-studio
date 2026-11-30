import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createStarterProject, createWidgetNode } from "@/core/document/factory";
import { parseProject } from "@/core/document/validate";
import type { WidgetNode } from "@/core/document/types";
import { generateDart } from "./generate";

const project = () => {
  const doc = createStarterProject("Animated", "blank");
  const text = createWidgetNode("Text");
  (text.props as { text: string }).text = "Hello";
  text.animation = { preset: "slideUp", durationMs: 450 };
  doc.screens[0].root.children.push(text as WidgetNode);
  const second = { ...doc.screens[0], id: "screen-second", name: "Second", route: "/second", pageTransition: "fade" as const };
  second.root = { ...createWidgetNode("Column"), children: [] } as WidgetNode;
  second.scaffold = undefined;
  doc.screens.push(second);
  const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.value;
};

describe("animations codegen", () => {
  const result = generateDart(project(), { project: true });
  const files = Object.fromEntries(result.files.map((f) => [f.path, f.content]));
  const home = Object.entries(files).find(([path]) => path.includes("home"))?.[1] ?? "";
  const router = files["lib/core/router/app_router.dart"] ?? "";

  it("dumps the project when ANIMATION_DIR is set", () => {
    const out = process.env.ANIMATION_DIR;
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

  it("emits the shared animations helper once", () => {
    expect(files["lib/shared/animations.dart"]).toContain("enum StudioEntrance");
    expect(files["lib/shared/animations.dart"]).toContain("Page<dynamic> studioPage(");
  });

  it("wraps an animated widget with its preset and duration", () => {
    expect(home).toContain("studioEntrance(");
    expect(home).toContain("StudioEntrance.slideUp");
    expect(home).toContain("450");
  });

  it("uses a custom page transition for the marked route", () => {
    expect(router).toContain("StudioPageTransition.fade");
    expect(router).toContain("studioPage(context, state");
  });
});
