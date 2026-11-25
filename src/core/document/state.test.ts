import { describe, expect, it } from "vitest";
import {
  BINDING_TYPES,
  createProject,
  createWidgetNode,
  parseProject,
  serializeProject,
  stateVariableSchema,
  statePlaceholderNames,
  validateInvariants,
  variableDartType,
  type ProjectDocument,
  type StateVariable,
  type WidgetNode,
} from "./index";

const variable = (over: Partial<StateVariable> & Pick<StateVariable, "id" | "name">): StateVariable => ({ type: "string", initial: "", scope: { type: "app" }, ...over });

function projectWith(variables: StateVariable[], nodes: WidgetNode[] = [], extraScreen = false): ProjectDocument {
  const doc = createProject("State");
  doc.state = { variables };
  doc.screens[0].root.children = nodes;
  if (extraScreen) {
    doc.screens.push({ ...structuredClone(doc.screens[0]), id: "scr_other", name: "Other", root: { ...structuredClone(doc.screens[0].root), id: "root_other", children: [] } });
  }
  return doc;
}
const withProps = (type: "Switch" | "TextField" | "Text" | "Button" | "Slider" | "RadioGroup", props: Record<string, unknown>): WidgetNode => {
  const n = createWidgetNode(type) as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, ...props } } as WidgetNode;
};
const messages = (doc: ProjectDocument) => validateInvariants(doc).map((i) => i.message);

describe("state variable schema", () => {
  it("accepts a valid variable and rejects a mismatching initial value, a non-integer int and bad names", () => {
    expect(stateVariableSchema.safeParse(variable({ id: "var_1", name: "email" })).success).toBe(true);
    expect(stateVariableSchema.safeParse(variable({ id: "var_1", name: "count", type: "int", initial: 1.5 })).success).toBe(false);
    expect(stateVariableSchema.safeParse(variable({ id: "var_1", name: "flag", type: "bool", initial: "yes" })).success).toBe(false);
    expect(stateVariableSchema.safeParse(variable({ id: "var_1", name: "Email" })).success).toBe(false);
    expect(stateVariableSchema.safeParse(variable({ id: "var_1", name: "class" })).success).toBe(false);
  });

  it("maps types to Dart and widgets to binding types", () => {
    expect(variableDartType("string")).toBe("String");
    expect(BINDING_TYPES).toEqual({ TextField: "string", Checkbox: "bool", Switch: "bool", Slider: "double", RadioGroup: "int" });
  });

  it("finds {{state.name}} placeholders but not list placeholders", () => {
    expect(statePlaceholderNames("Hi {{state.userName}}, {{ state.age }} {{field}}")).toEqual(["userName", "age"]);
  });
});

describe("project with state", () => {
  it("opens a project without state unchanged, and round-trips one with state", () => {
    const plain = createProject("Plain");
    expect(parseProject(JSON.parse(JSON.stringify(serializeProject(plain)))).ok).toBe(true);
    const doc = projectWith([variable({ id: "var_1", name: "email" })]);
    const back = parseProject(JSON.parse(JSON.stringify(serializeProject(doc))));
    expect(back.ok && back.value.state?.variables[0].name).toBe("email");
  });

  it("reports duplicate ids and names, and a scope pointing at a missing screen", () => {
    const doc = projectWith([
      variable({ id: "var_1", name: "email" }),
      variable({ id: "var_1", name: "other" }),
      variable({ id: "var_3", name: "email" }),
      variable({ id: "var_4", name: "x", scope: { type: "screen", screenId: "scr_missing" } }),
    ]);
    const m = messages(doc).join("\n");
    expect(m).toContain('duplicate id "var_1"');
    expect(m).toContain('variable name "email" is used twice');
    expect(m).toContain('unknown screen "scr_missing"');
  });

  it("checks bindings: unknown variable, wrong type", () => {
    const sw = withProps("Switch", { valueVariable: "var_missing" });
    expect(messages(projectWith([], [sw]))).toContain('unknown variable "var_missing"');
    const bad = withProps("Switch", { valueVariable: "var_1" });
    expect(messages(projectWith([variable({ id: "var_1", name: "s" })], [bad])).join("\n")).toContain("Switch needs a bool variable");
    const ok = withProps("Switch", { valueVariable: "var_1" });
    expect(messages(projectWith([variable({ id: "var_1", name: "enabled", type: "bool", initial: false })], [ok]))).toEqual([]);
  });

  it("checks `set` literal types and variable arguments", () => {
    const vars = [variable({ id: "var_1", name: "count", type: "int", initial: 0 })];
    const set = (value: unknown) => withProps("Button", { onPressed: { type: "set", variableId: "var_1", value } });
    expect(messages(projectWith(vars, [set(3)]))).toEqual([]);
    expect(messages(projectWith(vars, [set("x")])).join("\n")).toContain("needs an int value");
    expect(messages(projectWith(vars, [set(1.5)])).join("\n")).toContain("needs an int value");
    const call = withProps("Button", { onPressed: { type: "call", name: "go", args: [{ type: "variable", variableId: "var_zzz" }] } });
    expect(messages(projectWith(vars, [call]))).toContain('unknown variable "var_zzz"');
  });

  it("keeps a screen-scope variable inside its own screen and out of components", () => {
    const vars = [variable({ id: "var_1", name: "draft", scope: { type: "screen", screenId: "scr_other" } })];
    const bound = withProps("TextField", { valueVariable: "var_1" });
    expect(messages(projectWith(vars, [bound], true)).join("\n")).toContain("scoped to another screen");
    const doc = projectWith(vars, [], true);
    doc.screens[1].root.children = [withProps("TextField", { valueVariable: "var_1" })];
    expect(messages(doc)).toEqual([]);
    const withComponent = projectWith(vars, [], true);
    withComponent.components.push({ id: "cmp_1", name: "Field", root: withProps("TextField", { valueVariable: "var_1" }), exposedProps: [] });
    expect(messages(withComponent).join("\n")).toContain("components can only use app-scope variables");
  });
});
