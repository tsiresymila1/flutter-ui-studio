import { afterEach, describe, expect, it } from "vitest";
import { MCP_TOOLS, authorizedToken, bearerToken, connect, handleRpc, isConnected, respond } from "./mcp-server";

const original = process.env.STUDIO_MCP_TOKEN;
afterEach(() => {
  if (original === undefined) delete process.env.STUDIO_MCP_TOKEN;
  else process.env.STUDIO_MCP_TOKEN = original;
});

const withToken = (token = "secret-token") => {
  process.env.STUDIO_MCP_TOKEN = token;
  return token;
};

describe("inverse MCP bridge", () => {
  it("checks the bearer token in constant time", () => {
    const token = withToken();
    expect(bearerToken(new Request("http://x", { headers: { Authorization: `Bearer ${token}` } }))).toBe(token);
    expect(authorizedToken(token)).toBe(true);
    expect(authorizedToken("wrong-token")).toBe(false);
    expect(authorizedToken(null)).toBe(false);
    delete process.env.STUDIO_MCP_TOKEN;
    expect(authorizedToken(token)).toBe(false);
  });

  it("answers initialize and tools/list", async () => {
    withToken();
    const init = await handleRpc({ jsonrpc: "2.0", id: 1, method: "initialize" }, "secret-token");
    expect(init?.result).toMatchObject({ protocolVersion: "2025-06-18", capabilities: { tools: {} } });
    const list = await handleRpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }, "secret-token");
    expect((list?.result as { tools: { name: string }[] }).tools.map((t) => t.name)).toEqual(MCP_TOOLS.map((t) => t.name));
  });

  it("ignores notifications", async () => {
    expect(await handleRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, "t")).toBeNull();
  });

  it("relays a validated tool call to the tab and returns its answer", async () => {
    withToken();
    const events: { id: string; name: string; args: Record<string, unknown> }[] = [];
    const disconnect = connect("secret-token", (event) => events.push({ id: event.id, name: event.name, args: event.args }));
    expect(isConnected("secret-token")).toBe(true);
    try {
      const pending = handleRpc(
        { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "add_screen", arguments: { name: "Panier" } } },
        "secret-token",
      );
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ name: "add_screen", args: { name: "Panier" } });
      expect(respond("secret-token", events[0].id, { ok: true, result: { id: "new-screen" } })).toBe(true);
      const reply = await pending;
      expect(reply?.error).toBeUndefined();
      const result = reply?.result as { content: { text: string }[]; isError: boolean };
      expect(result.isError).toBe(false);
      expect(result.content[0].text).toContain("new-screen");
    } finally {
      disconnect();
    }
    expect(isConnected("secret-token")).toBe(false);
  });

  it("reports invalid arguments and a missing tab without hanging", async () => {
    withToken();
    const invalid = await handleRpc(
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "add_screen", arguments: {} } },
      "secret-token",
    );
    expect(((invalid?.result as { isError: boolean }).isError)).toBe(true);

    const offline = await handleRpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "list_screens" } }, "secret-token");
    const result = offline?.result as { content: { text: string }[]; isError: boolean };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("No studio tab");
  });
});
