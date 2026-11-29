import { afterEach, describe, expect, it } from "vitest";
import { mcpConfigured } from "./mcp";

const original = process.env.MCP_COMMAND;
afterEach(() => {
  if (original === undefined) delete process.env.MCP_COMMAND;
  else process.env.MCP_COMMAND = original;
});

describe("MCP configuration", () => {
  it("reports whether an MCP server is configured", () => {
    delete process.env.MCP_COMMAND;
    expect(mcpConfigured()).toBe(false);
    process.env.MCP_COMMAND = "npx";
    expect(mcpConfigured()).toBe(true);
  });
});
