import { describe, expect, it } from "vitest";
import { addPropRule, addVariable, createComponentFromNode, insertNode, setNodeVisibility, setPropElse } from "@/core/commands";
import { createProject, createWidgetNode, type Condition, type ProjectDocument, type WidgetNode } from "@/core/document";
import { generateDart } from "./generate";

type Step = { ok: boolean; doc?: ProjectDocument; error?: unknown };
const ok = (r: unknown): ProjectDocument => {
  const s = r as Step;
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const node = (type: "Text" | "Button" | "Column" | "Row" | "Container" | "Expanded" | "Opacity" | "TextField", props: Record<string, unknown> = {}): WidgetNode => {
  const n = createWidgetNode(type) as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, ...props } } as WidgetNode;
};
const idOf = (d: ProjectDocument, name: string) => d.state?.variables.find((v) => v.name === name)?.id ?? "";
const flat = (s: string) => s.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/,? \)/g, ")").replace(/,? \]/g, "]");
const eq = (doc: ProjectDocument, name: string, value: string | number | boolean): Condition => ({ type: "compare", left: { type: "variable", variableId: idOf(doc, name) }, op: "eq", right: { type: "value", value } });
const screenFile = (doc: ProjectDocument) => generateDart(doc, { project: true }).files.find((f) => f.path.includes("/presentation/"))?.content ?? "";

function base(): ProjectDocument {
  let doc = createProject("Cond");
  doc = ok(addVariable(doc, { name: "loggedIn", type: "bool", initial: false }));
  doc = ok(addVariable(doc, { name: "count", type: "int", initial: 0 }));
  return doc;
}
const add = (doc: ProjectDocument, parentId: string, n: WidgetNode) => ok(insertNode(doc, { parentId, node: n }));

describe("conditional UI codegen", () => {
  it("uses an explicit else value when no rule matches", () => {
    let doc = base();
    const text = node("Text", { text: "Title" });
    doc = add(doc, doc.screens[0].root.id, text);
    doc = ok(addPropRule(doc, text.id, "text", { when: eq(doc, "loggedIn", true), value: "Welcome" }));
    doc = ok(setPropElse(doc, text.id, "text", "Guest"));
    const screen = flat(screenFile(doc));
    expect(screen).toContain("ref.watch(loggedInProvider) == true ? 'Welcome' : 'Guest'");
    expect(screen).not.toContain("? 'Welcome' : 'Title'");
    expect(generateDart(doc, { project: true }).diagnostics).toEqual([]);
  });

  it("ORs the visibility else-if branches, including nested groups", () => {
    let doc = base();
    const text = node("Text", { text: "Hi" });
    doc = add(doc, doc.screens[0].root.id, text);
    doc = ok(setNodeVisibility(doc, text.id, {
      when: eq(doc, "loggedIn", true),
      elseIf: [{ type: "and", items: [eq(doc, "count", 1), eq(doc, "loggedIn", false)] }],
      else: "remove",
    }));
    const screen = flat(screenFile(doc));
    expect(screen).toContain("(ref.watch(loggedInProvider) == true) || (ref.watch(countProvider) == 1 && ref.watch(loggedInProvider) == false)");
    expect(generateDart(doc, { project: true }).diagnostics).toEqual([]);
  });

  it("emits a collection-if for a removable child in a list and reads the variable with ref.watch", () => {
    let doc = base();
    const col = node("Column");
    doc = add(doc, doc.screens[0].root.id, col);
    const hello = node("Text", { text: "Welcome" });
    doc = add(doc, col.id, hello);
    doc = add(doc, col.id, node("Text", { text: "Always" }));
    doc = ok(setNodeVisibility(doc, hello.id, { when: eq(doc, "loggedIn", true), else: "remove" }));
    const out = generateDart(doc, { project: true });
    expect(out.diagnostics).toEqual([]);
    const screen = flat(screenFile(doc));
    expect(screen).toContain("extends ConsumerWidget");
    expect(screen).toContain("if (ref.watch(loggedInProvider) == true) Text('Welcome'),");
    expect(screen).toContain("Text('Always')");
  });

  it("keeps the space with Visibility(maintainSize) when asked to", () => {
    let doc = base();
    const col = node("Column");
    doc = add(doc, doc.screens[0].root.id, col);
    const t = node("Text", { text: "Hi" });
    doc = add(doc, col.id, t);
    doc = ok(setNodeVisibility(doc, t.id, { when: eq(doc, "count", 3), else: "keepSpace" }));
    const screen = flat(screenFile(doc));
    expect(screen).toContain("Visibility(visible: ref.watch(countProvider) == 3, maintainState: true, maintainAnimation: true, maintainSize: true, child: Text('Hi'))");
  });

  it("uses a ternary with SizedBox.shrink for a single child", () => {
    let doc = base();
    const box = node("Container");
    doc = add(doc, doc.screens[0].root.id, box);
    const t = node("Text", { text: "Solo" });
    doc = add(doc, box.id, t);
    doc = ok(setNodeVisibility(doc, t.id, { when: { type: "not", item: eq(doc, "loggedIn", true) }, else: "remove" }));
    const screen = flat(screenFile(doc));
    expect(screen).toContain("child: !(ref.watch(loggedInProvider) == true) ? Text('Solo') : SizedBox.shrink()");
  });

  it("joins several conditions and reads {{state.x}} in a literal operand", () => {
    let doc = base();
    const t = node("Text", { text: "x" });
    doc = add(doc, doc.screens[0].root.id, t);
    const c: Condition = { type: "and", items: [eq(doc, "loggedIn", true), { type: "compare", left: { type: "variable", variableId: idOf(doc, "count") }, op: "ge", right: { type: "value", value: 2 } }] };
    doc = ok(setNodeVisibility(doc, t.id, { when: c, else: "remove" }));
    expect(flat(screenFile(doc))).toContain("ref.watch(loggedInProvider) == true && ref.watch(countProvider) >= 2");
  });

  it("builds a ternary chain for prop rules (first match wins, the prop value is the default)", () => {
    let doc = base();
    const t = node("Text", { text: "Hello" });
    doc = add(doc, doc.screens[0].root.id, t);
    doc = ok(addPropRule(doc, t.id, "text", { when: eq(doc, "count", 1), value: "One" }));
    doc = ok(addPropRule(doc, t.id, "text", { when: eq(doc, "loggedIn", true), value: "Back, {{state.count}}" }));
    const out = generateDart(doc, { project: true });
    expect(out.diagnostics).toEqual([]);
    expect(flat(screenFile(doc))).toContain("Text(ref.watch(countProvider) == 1 ? 'One' : ref.watch(loggedInProvider) == true ? 'Back, ${ref.watch(countProvider)}' : 'Hello')");
  });

  it("applies rules to booleans (enabled), numbers (opacity) and colors", () => {
    let doc = base();
    const b = node("Button", { label: "Go", enabled: true, backgroundColor: { hex: "#112233" } });
    const o = node("Opacity", { opacity: 1 });
    doc = add(doc, doc.screens[0].root.id, b);
    doc = add(doc, doc.screens[0].root.id, o);
    doc = add(doc, o.id, node("Text", { text: "faded" }));
    doc = ok(addPropRule(doc, b.id, "enabled", { when: eq(doc, "loggedIn", false), value: false }));
    doc = ok(addPropRule(doc, o.id, "opacity", { when: eq(doc, "count", 0), value: 0.5 }));
    doc = ok(addPropRule(doc, b.id, "backgroundColor", { when: eq(doc, "loggedIn", false), value: { hex: "#FF0000" } }));
    const screen = flat(screenFile(doc));
    expect(screen).toContain("onPressed: ref.watch(loggedInProvider) == false ? null : () {}");
    expect(screen).toContain("Opacity(opacity: ref.watch(countProvider) == 0 ? 0.5 : 1,");
    expect(screen).toContain("backgroundColor: ref.watch(loggedInProvider) == false ? Color(0xFFFF0000) : Color(0xFF112233)");
  });

  it("applies a rule to a property that is not set: the default is the argument left out (null), merged into the style bag", () => {
    let doc = base();
    const b = node("Button", { label: "Go" });
    doc = add(doc, doc.screens[0].root.id, b);
    doc = ok(addPropRule(doc, b.id, "backgroundColor", { when: eq(doc, "count", 0), value: { hex: "#FF0000" } }));
    const out = generateDart(doc, { project: true });
    expect(out.diagnostics).toEqual([]);
    expect(flat(screenFile(doc))).toContain("style: ElevatedButton.styleFrom(backgroundColor: ref.watch(countProvider) == 0 ? Color(0xFFFF0000) : null)");
  });

  it("merges the rules of several nested properties into the exact arguments they change", () => {
    let doc = base();
    const t = node("Text", { text: "Hi", style: { color: { hex: "#000000" } } });
    doc = add(doc, doc.screens[0].root.id, t);
    doc = ok(addPropRule(doc, t.id, "style.fontSize", { when: eq(doc, "count", 1), value: 30 }));
    doc = ok(addPropRule(doc, t.id, "style.color", { when: eq(doc, "count", 2), value: { hex: "#FF0000" } }));
    doc = ok(addPropRule(doc, t.id, "textAlign", { when: eq(doc, "loggedIn", true), value: "center" }));
    const out = generateDart(doc, { project: true });
    expect(out.diagnostics).toEqual([]);
    expect(flat(screenFile(doc))).toContain(
      "Text('Hi', style: TextStyle(color: ref.watch(countProvider) == 2 ? Color(0xFFFF0000) : Color(0xFF000000), fontSize: ref.watch(countProvider) == 1 ? 30 : null), textAlign: ref.watch(loggedInProvider) == true ? TextAlign.center : null)",
    );
  });

  it("removes a list item together with its gap when spacing is emitted as SizedBox", () => {
    let doc = base();
    const col = node("Column", { spacing: 8 });
    doc = add(doc, doc.screens[0].root.id, col);
    const a = node("Text", { text: "A" });
    const b = node("Text", { text: "B" });
    doc = add(doc, col.id, a);
    doc = add(doc, col.id, b);
    doc = ok(setNodeVisibility(doc, b.id, { when: eq(doc, "loggedIn", true), else: "remove" }));
    const screen = flat(generateDart(doc, { project: true, spacing: "sizedBox" }).files.find((f) => f.path.includes("/presentation/"))?.content ?? "");
    expect(screen).toContain("if (ref.watch(loggedInProvider) == true) ...[SizedBox(height: 8), Text('B')]");
  });

  it("works inside a component (app-scope variables) and its instances", () => {
    let doc = base();
    const col = node("Column");
    doc = add(doc, doc.screens[0].root.id, col);
    const t = node("Text", { text: "Badge" });
    doc = add(doc, col.id, t);
    doc = ok(setNodeVisibility(doc, t.id, { when: eq(doc, "loggedIn", true), else: "remove" }));
    doc = ok(createComponentFromNode(doc, col.id));
    const out = generateDart(doc, { project: true });
    const component = out.files.find((f) => f.path.includes("/widgets/") && f.content.includes("Badge"))?.content ?? "";
    expect(out.diagnostics).toEqual([]);
    expect(component).toContain("ConsumerWidget");
    expect(flat(component)).toContain("if (ref.watch(loggedInProvider) == true) Text('Badge')");
  });

  it("is a no-op without conditions (no Consumer, no wrapper)", () => {
    let doc = createProject("Plain");
    doc = add(doc, doc.screens[0].root.id, node("Text", { text: "Plain" }));
    const screen = screenFile(doc);
    expect(screen).toContain("StatelessWidget");
    expect(screen).not.toContain("Visibility");
  });
});
