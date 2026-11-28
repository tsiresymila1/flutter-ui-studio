import { describe, expect, it } from "vitest";
import { insertNode } from "@/core/commands";
import { createProject, createWidgetNode, type ProjectDocument, type WidgetNode } from "@/core/document";
import { generateDart } from "./generate";

const ok = (r: unknown): ProjectDocument => {
  const s = r as { ok: boolean; doc?: ProjectDocument; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const text = (value: string): WidgetNode => {
  const n = createWidgetNode("Text") as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, text: value } } as WidgetNode;
};

describe("internationalization skeleton", () => {
  it("exports literal UI strings as an English ARB, skipping dynamic text", () => {
    let doc = createProject("I18n");
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: text("Welcome back") }));
    doc = ok(insertNode(doc, { parentId: doc.screens[0].root.id, node: text("Hello {{name}}") }));
    const arb = generateDart(doc, { project: true }).files.find((f) => f.path === "lib/l10n/app_en.arb")?.content ?? "";
    const parsed = JSON.parse(arb) as Record<string, string>;
    expect(parsed["@@locale"]).toBe("en");
    expect(Object.values(parsed)).toContain("Welcome back");
    expect(Object.values(parsed)).not.toContain("Hello {{name}}");
  });
});
