import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createStarterProject, createWidgetNode } from "@/core/document/factory";
import { parseProject } from "@/core/document/validate";
import type { WidgetNode } from "@/core/document/types";
import { generateDart } from "./generate";

const project = () => {
  const doc = createStarterProject("Responsive", "blank");
  const text = createWidgetNode("Text");
  (text.props as { text: string }).text = "Hello";
  text.responsive = {
    hiddenOn: ["tablet"],
    tablet: { "style.fontSize": 20 },
    desktop: { text: "Desktop title", "style.fontSize": 32 },
  };
  doc.screens[0].root.children.push(text as unknown as WidgetNode);
  const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.value;
};

describe("responsive layouts codegen", () => {
  const result = generateDart(project(), { project: true });
  const files = Object.fromEntries(result.files.map((f) => [f.path, f.content]));
  const screen = Object.entries(files).find(([path]) => path.includes("home"))?.[1] ?? "";

  it("dumps the project when RESPONSIVE_DIR is set", () => {
    const out = process.env.RESPONSIVE_DIR;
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

  it("emits the responsive helper once for the project", () => {
    expect(files["lib/shared/responsive.dart"]).toContain("enum StudioBreakpoint { mobile, tablet, desktop }");
    expect(files["lib/shared/responsive.dart"]).toContain("studioResponsive<T>(BuildContext context");
  });

  it("merges breakpoint overrides into ternaries at the right arguments", () => {
    expect(screen).toContain("studioBreakpointOf(context) == StudioBreakpoint.desktop");
    expect(screen).toContain("'Desktop title'");
    expect(screen).toContain(": 'Hello'");
    expect(screen).toContain("? 20");
    expect(screen).toContain("? 32");
  });

  it("hides the widget on the listed breakpoints", () => {
    expect(screen).toContain("studioBreakpointOf(context) != StudioBreakpoint.tablet");
  });

  it("imports the helper from the screens that use it", () => {
    expect(screen).toContain("shared/responsive.dart");
  });
});
