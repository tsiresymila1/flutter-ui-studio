import { describe, expect, it } from "vitest";
import { draftLspFiles } from "./draft-lsp";

describe("draft LSP project", () => {
  it("wraps the draft with its props and variables and reports the line offset", () => {
    const { files, lineOffset, path } = draftLspFiles("return Text(title);", {
      props: [{ name: "title", type: "String" }],
      variables: [{ name: "count", type: "int" }],
    });
    expect(path).toBe("lib/draft.dart");
    const source = files.find((f) => f.path === path)?.content ?? "";
    expect(source).toContain("String title;");
    expect(source).toContain("final countValue = ref.watch(countProvider);");
    expect(source).toContain("return Text(title);");
    expect(source.split("\n")[lineOffset]).toBe("return Text(title);");
  });
});
