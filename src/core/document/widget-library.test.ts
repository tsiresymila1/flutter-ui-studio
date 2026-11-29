import { describe, expect, it } from "vitest";
import { addCustomWidget, updateCustomWidget } from "@/core/commands";
import { createProject } from "./factory";
import { generateDart } from "@/core/codegen/generate";
import { parseWidgetLibrary, serializeWidgetLibrary } from "./custom-widgets";

const ok = (r: unknown) => {
  const s = r as { ok: boolean; doc?: unknown; error?: unknown };
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc as ReturnType<typeof createProject>;
};

describe("widget library JSON", () => {
  it("round-trips custom widgets with props, imports and body", () => {
    let doc = ok(addCustomWidget(createProject("Lib"), { name: "FancyCard", props: [{ key: "title", type: "string" }], body: "return Text(title);" }));
    const id = doc.customWidgets?.[0].id ?? "";
    doc = ok(updateCustomWidget(doc, id, { imports: ["package:audioplayers/audioplayers.dart"], doc: "A card" }));
    const json = serializeWidgetLibrary(doc);
    const parsed = parseWidgetLibrary(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.widgets[0]).toMatchObject({ name: "FancyCard", imports: ["package:audioplayers/audioplayers.dart"] });
      expect(generateDart({ ...doc, customWidgets: parsed.widgets }, { project: true }).files.some((f) => f.content.includes("package:audioplayers/audioplayers.dart"))).toBe(true);
    }
  });

  it("refuses malformed libraries", () => {
    expect(parseWidgetLibrary("not json").ok).toBe(false);
    expect(parseWidgetLibrary('{"format":"other","version":1,"widgets":[]}').ok).toBe(false);
    expect(parseWidgetLibrary('{"format":"studio-widget-library","version":1,"widgets":[{"id":"a"}]}').ok).toBe(false);
  });
});
