import { describe, expect, it } from "vitest";
import { dartMarkers, dartSuggestions } from "./dart-intellisense";

describe("Dart editor completions", () => {
  it("puts the names in scope before keywords and snippets", () => {
    const all = dartSuggestions([
      { label: "title", detail: "String", kind: "field" },
      { label: "onTap", detail: "VoidCallback", kind: "field" },
    ]);
    expect(all.slice(0, 2).map((s) => s.label)).toEqual(["title", "onTap"]);
    expect(all[0].detail).toBe("String");
    expect(all.some((s) => s.label === "return")).toBe(true);
    expect(all.some((s) => s.label === "setState(…)")).toBe(true);
    expect(all.filter((s) => s.label === "context")).toHaveLength(1);
  });

  it("keeps a name in scope even when a built-in has the same label", () => {
    const all = dartSuggestions([{ label: "context", detail: "my prop", kind: "field" }]);
    expect(all[0]).toMatchObject({ label: "context", detail: "my prop" });
  });
});

describe("Dart structural markers", () => {
  it("reports nothing for a valid body", () => {
    expect(dartMarkers("return Text('hi ${name}');\n")).toEqual([]);
  });

  it("points at an unmatched closing brace", () => {
    const [marker] = dartMarkers("return Text('x');\n}");
    expect(marker).toMatchObject({ line: 2, column: 1, message: 'Unexpected "}"' });
  });

  it("points at the opening quote of an unterminated string", () => {
    const [marker] = dartMarkers("return 'oops\n");
    expect(marker).toMatchObject({ line: 1, message: "Unterminated string" });
  });

  it("points at an unterminated block comment", () => {
    const [marker] = dartMarkers("return Text('x');\n/* never closed");
    expect(marker).toMatchObject({ line: 2, message: "Unterminated comment" });
  });

  it("reports an interpolation that never closes", () => {
    const markers = dartMarkers("return '${name';");
    expect(markers.length).toBeGreaterThan(0);
    expect(markers.some((m) => m.message.includes("interpolation") || m.message.includes('Unclosed'))).toBe(true);
  });

  it("does not count delimiters inside strings or comments", () => {
    expect(dartMarkers("// }\nfinal s = '{[';\n/* ( */\nreturn s;")).toEqual([]);
  });
});
