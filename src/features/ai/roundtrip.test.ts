import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/ai/route";
import { addScreen, insertNode, setNodeProp } from "@/core/commands";
import { generateDart } from "@/core/codegen/generate";
import { createStarterProject, createWidgetNode } from "@/core/document/factory";
import { parseProject } from "@/core/document/validate";
import { parseAiFlow, aiFlowToAction, parseAiScreen, aiSpecToNodes } from "@/core/document/ai-spec";

const original = { provider: process.env.AI_PROVIDER, model: process.env.AI_MODEL };
afterEach(() => {
  for (const [key, value] of Object.entries({ AI_PROVIDER: original.provider, AI_MODEL: original.model })) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  vi.unstubAllEnvs();
});

const live = process.env.AI_LIVE === "1" ? it : it.skip;

describe("AI round-trip", () => {
  live("prompt -> validated spec -> editable document -> Dart", async () => {
    vi.stubEnv("AI_PROVIDER", process.env.AI_PROVIDER || "opencode-cli");
    process.env.AI_MODEL ||= "opencode/hy4-flash-free";
    const request = new Request("http://localhost/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json", host: "localhost", origin: "http://localhost" },
      body: JSON.stringify({ mode: "generate", prompt: "A profile screen with an avatar, a name and a Save button", context: "Project: Round trip\nScreens: Home" }),
    });
    const response = await POST(request);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { text?: string; error?: string };
    expect(body.error).toBeUndefined();
    expect(body.text).toBeTruthy();

    const parsed = parseAiScreen(body.text!);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    let doc = createStarterProject("Round trip", "blank");
    const created = addScreen(doc, { name: parsed.spec.name });
    expect(created.ok).toBe(true);
    if (!created.ok || !created.doc) return;
    doc = created.doc;
    const screenId = doc.screens[doc.screens.length - 1].root.id;
    for (const node of aiSpecToNodes(parsed.spec, doc.state?.variables ?? [])) {
      const inserted = insertNode(doc, { parentId: screenId, node });
      expect(inserted.ok).toBe(true);
      if (inserted.ok && inserted.doc) doc = inserted.doc;
    }

    const saved = parseProject(JSON.parse(JSON.stringify(doc)));
    expect(saved.ok).toBe(true);
    const generated = generateDart(saved.ok ? saved.value : doc, { project: true });
    expect(generated.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  }, 180_000);

  live("prompt -> validated flow -> Dart", async () => {
    vi.stubEnv("AI_PROVIDER", process.env.AI_PROVIDER || "opencode-cli");
    process.env.AI_MODEL ||= "opencode/hy4-flash-free";
    const request = new Request("http://localhost/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json", host: "localhost", origin: "http://localhost" },
      body: JSON.stringify({ mode: "generate_flow", prompt: "When the user taps, show a success message and go back", context: "Project: Round trip\nScreens: Home\nVariables: count:int" }),
    });
    const response = await POST(request);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { text?: string; error?: string };
    expect(body.error).toBeUndefined();
    const parsed = parseAiFlow(body.text!);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const action = aiFlowToAction(parsed.steps);
    expect(action.type).toBe("flow");
    const doc = createStarterProject("Round trip", "blank");
    const btn = createWidgetNode("Button");
    (btn.props as Record<string, unknown>).label = "Run";
    doc.screens[0].root.children.push(btn as never);
    const result = setNodeProp(doc, btn.id, "onPressed", action);
    expect(result.ok).toBe(true);
    const saved = parseProject(JSON.parse(JSON.stringify(result.ok ? result.doc : doc)));
    if (!saved.ok) console.error("FLOW PARSE", JSON.stringify(saved.errors));
    expect(saved.ok).toBe(true);
    const generated = generateDart(saved.ok ? saved.value : doc, { project: true });
    expect(generated.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  }, 180_000);
});
