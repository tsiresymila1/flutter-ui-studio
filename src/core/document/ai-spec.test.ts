import { describe, expect, it } from "vitest";
import { aiFlowToAction, aiSpecToNodes, parseAiFlow, parseAiScreen } from "./ai-spec";

describe("AI screen spec", () => {
  it("parses a fenced JSON reply", () => {
    const parsed = parseAiScreen('```json\n{"name":"Dashboard","widgets":[{"type":"Text","text":"Welcome"},{"type":"Button","label":"Go"}]}\n```');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.spec.widgets).toHaveLength(2);
  });

  it("refuses unknown fields and widget types", () => {
    expect(parseAiScreen('{"name":"X","widgets":[{"type":"Image"}]}').ok).toBe(false);
    expect(parseAiScreen('{"name":"X","widgets":[{"type":"Text","text":"ok","action":"danger"}]}').ok).toBe(false);
    expect(parseAiScreen("not json").ok).toBe(false);
  });

  it("parses a fenced flow array", () => {
    const parsed = parseAiFlow('```json\n[{"type":"snackbar","message":"done"},{"type":"back"}]\n```');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.steps).toHaveLength(2);
  });

  it("accepts {steps:[...]}", () => {
    const parsed = parseAiFlow('{"steps":[{"type":"wait","ms":100}]}');
    expect(parsed.ok).toBe(true);
  });

  it("rejects unknown step types", () => {
    expect(parseAiFlow('[{"type":"teleport"}]').ok).toBe(false);
    expect(parseAiFlow("not json").ok).toBe(false);
  });

  it("converts steps into a flow action", () => {
    const parsed = parseAiFlow('[{"type":"back"}]');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(aiFlowToAction(parsed.steps).type).toBe("flow");
  });

  it("binds only variables that exist", () => {
    const parsed = parseAiScreen('{"name":"Form","widgets":[{"type":"TextField","labelText":"Email","variableName":"email"},{"type":"TextField","labelText":"Other","variableName":"missing"}]}');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const nodes = aiSpecToNodes(parsed.spec, [{ id: "v1", name: "email", type: "string", initial: "", scope: { type: "app" } }]);
    expect(((nodes[0] as { props: { valueVariable?: string } }).props).valueVariable).toBe("v1");
    expect(((nodes[1] as { props: { valueVariable?: string } }).props).valueVariable).toBeUndefined();
  });
});
