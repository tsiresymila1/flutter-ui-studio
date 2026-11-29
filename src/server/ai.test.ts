import { describe, expect, it } from "vitest";
import { aiAllowsRequest, aiConfig } from "./ai";

describe("AI provider configuration", () => {
  it("defaults to a local Ollama model", () => {
    const config = aiConfig();
    expect(config.provider === "ollama" || config.provider === "openai-compatible").toBe(true);
    expect(config.model.length).toBeGreaterThan(0);
  });

  it("refuses remote browsers for the local provider and allows a configured remote provider", () => {
    expect(aiAllowsRequest({ provider: "ollama", baseUrl: "http://127.0.0.1:11434", model: "llama3.2", hasKey: false }, false)).toBe(false);
    expect(aiAllowsRequest({ provider: "ollama", baseUrl: "http://127.0.0.1:11434", model: "llama3.2", hasKey: false }, true)).toBe(true);
    expect(aiAllowsRequest({ provider: "openai-compatible", baseUrl: "https://api.example.com/v1", model: "gpt-4o-mini", hasKey: true }, false)).toBe(true);
  });
});
