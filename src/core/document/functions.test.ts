import { describe, expect, it } from "vitest";
import {
  callCounts,
  createProject,
  createWidgetNode,
  functionBodyError,
  functionDefinitionSchema,
  functionHomes,
  functionImportError,
  validateInvariants,
  type ProjectDocument,
  type WidgetNode,
} from "./index";

const btn = (name: string): WidgetNode => {
  const n = createWidgetNode("Button") as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, onPressed: { type: "call", name } } } as WidgetNode;
};
const fn = (name: string, body = "") => ({ id: `fn_${name}`, name, body });

function twoScreens(): ProjectDocument {
  const doc = createProject("F");
  doc.screens.push({ ...structuredClone(doc.screens[0]), id: "scr_b", name: "Other", root: { ...structuredClone(doc.screens[0].root), id: "root_b", children: [] } });
  return doc;
}

describe("function body check", () => {
  it("accepts balanced code, strings and comments containing delimiters", () => {
    expect(functionBodyError("final a = [1, {2: (3)}];\nprint('}{ ) ]');\n// ) not code\n/* { */")).toBeNull();
    expect(functionBodyError("final s = '''multi\n} line''';")).toBeNull();
    expect(functionBodyError("print('it\\'s ${1 + 2}');")).toBeNull();
    expect(functionBodyError("print('${m['k']} and ${f('a)')}');")).toBeNull();
    expect(functionBodyError("print('${a(}');")).not.toBeNull();
    expect(functionBodyError("")).toBeNull();
  });

  it("reports unbalanced delimiters and unterminated strings with a line", () => {
    expect(functionBodyError("if (a) {\n  b();")).toMatch(/"\{" at line 1 is never closed/);
    expect(functionBodyError("b();\n}")).toMatch(/Unexpected "\}" at line 2/);
    expect(functionBodyError("a(]")).toMatch(/line 1/);
    expect(functionBodyError("print('abc);")).toMatch(/unterminated string/i);
    expect(functionBodyError("/* never closed")).toMatch(/unterminated comment/i);
    expect(functionBodyError("x".repeat(20_001))).toMatch(/20 000/);
  });
});

describe("function definition schema", () => {
  it("validates name, imports and body size", () => {
    expect(functionDefinitionSchema.safeParse({ id: "fn_1", name: "onLogin", body: "x();" }).success).toBe(true);
    expect(functionDefinitionSchema.safeParse({ id: "fn_1", name: "On Login", body: "" }).success).toBe(false);
    expect(functionDefinitionSchema.safeParse({ id: "fn_1", name: "class", body: "" }).success).toBe(false);
    expect(functionDefinitionSchema.safeParse({ id: "fn_1", name: "a", body: "", imports: ["package:http/http.dart", "dart:async"] }).success).toBe(true);
    expect(functionDefinitionSchema.safeParse({ id: "fn_1", name: "a", body: "", imports: ["http://evil"] }).success).toBe(false);
    expect(functionDefinitionSchema.safeParse({ id: "fn_1", name: "a", body: "", imports: Array.from({ length: 11 }, (_, i) => `dart:lib${i}`) }).success).toBe(false);
    expect(functionImportError("package:http/http.dart")).toBeNull();
    expect(functionImportError("file:///etc/passwd")).not.toBeNull();
  });
});

describe("project invariants for functions", () => {
  it("reports duplicate names/ids, a body that breaks the file, and a name that collides with a provider", () => {
    const doc = createProject("F");
    doc.state = { variables: [{ id: "var_1", name: "status", type: "string", initial: "", scope: { type: "app" } }] };
    doc.functions = [fn("go"), { id: "fn_go", name: "go2", body: "{" }, fn("statusProvider")];
    const m = validateInvariants(doc).map((i) => i.message).join("\n");
    expect(m).toContain('duplicate id "fn_go"');
    expect(m).toMatch(/function "go2": "\{" at line 1/);
    expect(m).toContain('function name "statusProvider" collides');
    doc.functions = [fn("go"), { id: "fn_other", name: "go", body: "" }];
    expect(validateInvariants(doc).map((i) => i.message).join("\n")).toContain('function name "go" is used twice');
  });
});

describe("functionHomes", () => {
  it("puts a function called from one screen in that feature, several screens or a component in shared", () => {
    const doc = twoScreens();
    doc.screens[0].root.children = [btn("onlyHome"), btn("both")];
    doc.screens[1].root.children = [btn("both"), btn("onlyOther")];
    doc.components.push({ id: "cmp_1", name: "Card", root: btn("fromComponent"), exposedProps: [] });
    const homes = functionHomes(doc);
    expect(homes.get("onlyHome")).toEqual({ type: "feature", screenId: doc.screens[0].id });
    expect(homes.get("onlyOther")).toEqual({ type: "feature", screenId: "scr_b" });
    expect(homes.get("both")).toEqual({ type: "shared" });
    expect(homes.get("fromComponent")).toEqual({ type: "shared" });
    expect(homes.has("nobodyCalls")).toBe(false);
  });

  it("counts calls in a screen scaffold and in component instance overrides as that screen's", () => {
    const doc = twoScreens();
    doc.screens[1].scaffold = { fab: { icon: "add", location: "endFloat", onPressed: { type: "call", name: "fromFab" } } } as never;
    const homes = functionHomes(doc);
    expect(homes.get("fromFab")).toEqual({ type: "feature", screenId: "scr_b" });
  });
});

describe("callCounts", () => {
  it("counts calls per name over screens, scaffold and components", () => {
    const doc = twoScreens();
    doc.screens[0].root.children = [btn("a"), btn("a"), btn("b")];
    doc.screens[1].scaffold = { fab: { icon: "add", location: "endFloat", onPressed: { type: "call", name: "a" } } } as never;
    doc.components.push({ id: "cmp_1", name: "Card", root: btn("b"), exposedProps: [] });
    const counts = callCounts(doc);
    expect(counts.get("a")).toBe(3);
    expect(counts.get("b")).toBe(2);
  });
});
