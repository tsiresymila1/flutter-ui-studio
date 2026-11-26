import { describe, expect, it } from "vitest";
import { applyToken, filterSuggestions, hashQuery, type Suggestion } from "./hash-token";

describe("# suggestions", () => {
  it("finds the #word before the caret, only at the start of a word", () => {
    expect(hashQuery("Hello #na", 9)).toEqual({ start: 6, query: "na" });
    expect(hashQuery("#", 1)).toEqual({ start: 0, query: "" });
    expect(hashQuery("https://x/#frag", 15)).toBeNull(); // a URL fragment is not a suggestion
    expect(hashQuery("a#b", 3)).toBeNull();
    expect(hashQuery("Hello #na tail", 9)).toEqual({ start: 6, query: "na" }); // the caret decides, not the end of the text
    expect(hashQuery("Hello #na ", 10)).toBeNull(); // the word ended
    expect(hashQuery("{{#", 3)).toEqual({ start: 2, query: "" });
  });

  it("replaces the #word with the token and puts the caret after it", () => {
    expect(applyToken("Hi #na!", 6, "{{state.name}}")).toEqual({ text: "Hi {{state.name}}!", caret: 17 });
    expect(applyToken("no hash", 3, "x")).toEqual({ text: "no hash", caret: 3 });
  });

  it("filters by label (prefix first) or group", () => {
    const all: Suggestion[] = [
      { id: "1", group: "State", label: "count", token: "{{state.count}}" },
      { id: "2", group: "State", label: "account", token: "{{state.account}}" },
      { id: "3", group: "Result", label: "response", token: "{{out.response}}" },
    ];
    expect(filterSuggestions(all, "co").map((s) => s.id)).toEqual(["1", "2"]);
    expect(filterSuggestions(all, "res").map((s) => s.id)).toEqual(["3"]);
    expect(filterSuggestions(all, "")).toHaveLength(3);
    expect(filterSuggestions(all, "zzz")).toEqual([]);
  });
});
