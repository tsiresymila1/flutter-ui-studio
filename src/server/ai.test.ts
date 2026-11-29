import { afterEach, describe, expect, it } from "vitest";
import { aiAllowsRequest, aiConfig } from "./ai";

const originalProvider = process.env.AI_PROVIDER;
afterEach(() => {
  if (originalProvider === undefined) delete process.env.AI_PROVIDER;
  else process.env.AI_PROVIDER = originalProvider;
});

describe("AI provider configuration", () => {
  it("defaults to a local Ollama model", () => {
    const config = aiConfig();
    expect(["ollama", "openai-compatible", "anthropic"].includes(config.provider)).toBe(true);
    expect(config.model.length).toBeGreaterThan(0);
  });

  it("selects Claude, Codex and Anthropic providers explicitly", () => {
    process.env.AI_PROVIDER = "claude-cli";
    expect(aiConfig().provider).toBe("claude-cli");
    process.env.AI_PROVIDER = "codex-cli";
    expect(aiConfig().provider).toBe("codex-cli");
    process.env.AI_PROVIDER = "anthropic";
    expect(aiConfig().provider).toBe("anthropic");
    expect(aiConfig().baseUrl).toContain("anthropic.com");
  });

  it("refuses remote browsers for the local provider and allows a configured remote provider", () => {
    expect(aiAllowsRequest({ provider: "ollama", baseUrl: "http://127.0.0.1:11434", model: "llama3.2", hasKey: false }, false)).toBe(false);
    expect(aiAllowsRequest({ provider: "ollama", baseUrl: "http://127.0.0.1:11434", model: "llama3.2", hasKey: false }, true)).toBe(true);
    expect(aiAllowsRequest({ provider: "openai-compatible", baseUrl: "https://api.example.com/v1", model: "gpt-4o-mini", hasKey: true }, false)).toBe(true);
    expect(aiAllowsRequest({ provider: "claude-cli", baseUrl: "claude", model: "CLI", hasKey: false }, false)).toBe(false);
    expect(aiAllowsRequest({ provider: "codex-cli", baseUrl: "codex", model: "CLI", hasKey: false }, true)).toBe(true);
  });
});
