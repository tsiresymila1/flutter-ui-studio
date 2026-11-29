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
