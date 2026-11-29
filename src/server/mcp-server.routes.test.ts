import { afterEach, describe, expect, it } from "vitest";
import { POST as respond } from "@/app/api/bridge/respond/route";
import { GET as stream } from "@/app/api/bridge/stream/route";
import { GET as mcpGet, OPTIONS as mcpOptions, POST as mcpPost } from "@/app/api/mcp/server/route";

const original = process.env.STUDIO_MCP_TOKEN;
afterEach(() => {
  if (original === undefined) delete process.env.STUDIO_MCP_TOKEN;
  else process.env.STUDIO_MCP_TOKEN = original;
});

const withToken = () => {
  process.env.STUDIO_MCP_TOKEN = "e2e-token";
  return { Authorization: "Bearer e2e-token", "Content-Type": "application/json" };
};

const rpc = (method: string, params?: Record<string, unknown>, headers?: Record<string, string>) =>
  mcpPost(new Request("http://studio/api/mcp/server", { method: "POST", headers: headers ?? withToken(), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }));

describe("inverse MCP HTTP routes", () => {
  it("protects the endpoint and answers initialize", async () => {
    withToken();
    expect((await mcpGet(new Request("http://studio/api/mcp/server"))).status).toBe(401);
    expect((await mcpOptions()).status).toBe(204);
    const info = await mcpGet(new Request("http://studio/api/mcp/server", { headers: { Authorization: "Bearer e2e-token" } }));
    expect(info.status).toBe(200);
    expect((await info.json())).toMatchObject({ name: "flutter-ui-studio", transport: "streamable-http" });

    const reply = await rpc("initialize");
    expect(reply.status).toBe(200);
    expect(((await reply.json()) as { result: { protocolVersion: string } }).result.protocolVersion).toBe("2025-06-18");
  });

  it("relays a tool call through a real SSE stream and posts the answer back", async () => {
    const headers = withToken();
    const controller = new AbortController();
    const streamResponse = await stream(new Request("http://studio/api/bridge/stream?token=e2e-token", { signal: controller.signal }));
    expect(streamResponse.status).toBe(200);
    expect(streamResponse.headers.get("content-type")).toContain("text/event-stream");
    try {
      const reader = streamResponse.body!.getReader();
      const decoder = new TextDecoder();
      const first = decoder.decode((await reader.read()).value ?? new Uint8Array());
      expect(first).toContain("event: ready");

      const pending = rpc("tools/call", { name: "studio_status", arguments: {} }, headers);
      const second = decoder.decode((await reader.read()).value ?? new Uint8Array());
      expect(second).toContain('"type":"tool_call"');
      const call = JSON.parse(second.split("data: ")[1].split("\n")[0]) as { id: string; name: string };
      expect(call.name).toBe("studio_status");

      const answered = await respond(
        new Request("http://studio/api/bridge/respond", {
          method: "POST",
          headers,
          body: JSON.stringify({ token: "e2e-token", id: call.id, ok: true, result: { name: "Panier" } }),
        }),
      );
      expect(answered.status).toBe(200);
      const body = (await (await pending).json()) as { result: { content: { text: string }[] } };
      expect(body.result.content[0].text).toContain("Panier");
    } finally {
      controller.abort();
    }
  });
});
