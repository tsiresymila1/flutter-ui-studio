import { describe, expect, it } from "vitest";
import { parseMachineOutput } from "./dart-analyzer";

describe("Flutter analyzer machine output", () => {
  it("parses errors, warnings and positions", () => {
    const lines = [
      '{"event":"diagnostic","diagnostic":{"category":"ERROR","problemMessage":"Undefined name \'foo\'.","location":{"file":"lib/main.dart","range":{"start":{"line":9,"column":4}}}}}',
      '{"event":"diagnostic","diagnostic":{"category":"WARNING","problemMessage":"Unused import.","location":{"file":"lib/app.dart","range":{"start":{"line":1,"column":0}}}}}',
      '{"event":"analysisDone","durationMilliseconds":42}',
      "not json",
    ].join("\n");
    expect(parseMachineOutput(lines)).toEqual([
      { path: "lib/main.dart", line: 10, column: 5, severity: "error", message: "Undefined name 'foo'." },
      { path: "lib/app.dart", line: 2, column: 1, severity: "warning", message: "Unused import." },
    ]);
  });

  it("returns nothing for a clean analysis", () => {
    expect(parseMachineOutput('{"event":"analysisDone","durationMilliseconds":12}\n')).toEqual([]);
  });
});

describe("LSP framing", () => {
  it("reads Content-Length framed messages across chunks", async () => {
    const { readMessages } = await import("./dart-lsp");
    const message = JSON.stringify({ jsonrpc: "2.0", id: 1, result: { ok: true } });
    const frame = `Content-Length: ${Buffer.byteLength(message)}\r\n\r\n${message}`;
    const bytes = Buffer.from(frame + "partial");
    const first = readMessages([bytes.subarray(0, 30)]);
    expect(first.messages).toEqual([]);
    const second = readMessages([first.rest, bytes.subarray(30)]);
    expect(second.messages).toEqual([{ jsonrpc: "2.0", id: 1, result: { ok: true } }]);
    expect(second.rest.toString()).toBe("partial");
  });
});
