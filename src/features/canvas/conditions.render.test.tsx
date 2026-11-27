// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createWidgetNode, expandInstances, type Condition, type StateVariable, type WidgetNode } from "@/core/document";
import { applyPropRules } from "./preview/conditions";
import { SCREEN_CONSTRAINTS } from "@/core/layout";
import { BASELINE_SCHEME } from "@/core/theme";
import { renderNode } from "./preview/render-node";

afterEach(cleanup);
const v = (id: string, name: string, type: StateVariable["type"], initial: StateVariable["initial"]): StateVariable => ({ id, name, type, initial, scope: { type: "app" } });
const variables = [v("v1", "loggedIn", "bool", false), v("v2", "count", "int", 2), v("v3", "name", "string", "Ana")];
const eq = (id: string, value: string | number | boolean): Condition => ({ type: "compare", left: { type: "variable", variableId: id }, op: "eq", right: { type: "value", value } });
const text = (t: string, extra: Partial<WidgetNode> = {}): WidgetNode => {
  const n = createWidgetNode("Text") as WidgetNode;
  return { ...n, props: { ...(n as { props: object }).props, text: t }, ...extra } as WidgetNode;
};
const column = (children: WidgetNode[]): WidgetNode => ({ ...(createWidgetNode("Column") as WidgetNode), children });
const paint = (n: WidgetNode, conditions = true) => render(<div>{renderNode(n, SCREEN_CONSTRAINTS, { theme: { colors: [], textStyles: [] }, scheme: BASELINE_SCHEME, variables, conditions })}</div>);

describe("conditional UI on the canvas (variables at their initial values)", () => {
  it("leaves out a widget whose condition is false and shows one whose condition holds", () => {
    const tree = column([
      text("Hidden", { visibleWhen: { when: eq("v1", true), else: "remove" } }),
      text("Shown", { visibleWhen: { when: eq("v2", 2), else: "remove" } }),
      text("Plain"),
    ]);
    const { container } = paint(tree);
    expect(container.textContent).toBe("ShownPlain");
  });

  it("keeps the space of a hidden widget (invisible, not removed)", () => {
    const { container } = paint(column([text("Ghost", { visibleWhen: { when: eq("v1", true), else: "keepSpace" } })]));
    const ghost = container.querySelector('[data-conditional-hidden="true"]') as HTMLElement;
    expect(ghost).toBeTruthy();
    expect(ghost.style.visibility).toBe("hidden");
    expect(container.textContent).toBe("Ghost");
  });

  it("applies the first matching prop rule and falls back to the prop value", () => {
    const rules = { text: [{ when: eq("v1", true), value: "A" }, { when: eq("v2", 2), value: "B {{state.name}}" }, { when: eq("v2", 2), value: "C" }] };
    expect(paint(text("Default", { propRules: rules })).container.textContent).toBe("B Ana");
    expect(paint(text("Default", { propRules: { text: [{ when: eq("v1", true), value: "A" }] } })).container.textContent).toBe("Default");
  });

  it("evaluates and/or/not and comparisons", () => {
    const and: Condition = { type: "and", items: [eq("v2", 2), { type: "not", item: eq("v1", true) }] };
    const gt: Condition = { type: "compare", left: { type: "variable", variableId: "v2" }, op: "gt", right: { type: "value", value: 5 } };
    const or: Condition = { type: "or", items: [gt, eq("v3", "Ana")] };
    expect(paint(text("x", { visibleWhen: { when: and, else: "remove" } })).container.textContent).toBe("x");
    expect(paint(text("y", { visibleWhen: { when: gt, else: "remove" } })).container.textContent).toBe("");
    expect(paint(text("z", { visibleWhen: { when: or, else: "remove" } })).container.textContent).toBe("z");
  });

  it("marks conditional widgets so they can be spotted, and shows everything when the preview is off", () => {
    const tree = column([text("Hidden", { visibleWhen: { when: eq("v1", true), else: "remove" } }), text("Rule", { propRules: { text: [{ when: eq("v1", true), value: "Other" }] } })]);
    const on = paint(tree);
    expect(on.container.querySelectorAll('[data-conditional="true"]')).toHaveLength(1); // only the rule one is drawn
    cleanup();
    const off = paint(tree, false);
    expect(off.container.textContent).toBe("HiddenRule");
    expect(off.container.querySelectorAll('[data-conditional="true"]')).toHaveLength(2);
  });

  it("keeps an instance's own condition when the instance is expanded", () => {
    const inner = text("Inside");
    const component = { id: "c1", name: "Box", root: column([inner]), exposedProps: [] };
    const instance = { ...(createWidgetNode("ComponentInstance") as WidgetNode), props: { componentId: "c1", overrides: {} }, visibleWhen: { when: eq("v1", true), else: "remove" as const } } as WidgetNode;
    const expanded = expandInstances({ components: [component] }, column([instance]));
    expect(paint(expanded).container.textContent).toBe("");
    expect(paint(expandInstances({ components: [component] }, column([{ ...instance, visibleWhen: undefined } as WidgetNode]))).container.textContent).toBe("Inside");
  });

  it("applies rules on nested properties that are not set, on enums and on instance parameters", () => {
    const sized = text("Hi", { propRules: { "style.fontSize": [{ when: eq("v2", 2), value: 33 }], textAlign: [{ when: eq("v2", 2), value: "right" }] } });
    const { container } = paint(sized);
    const el = container.firstElementChild?.firstElementChild as HTMLElement;
    expect(el.style.fontSize).toBe("33px");
    expect(el.style.textAlign).toBe("right");
    cleanup();
    expect((paint(sized, false).container.firstElementChild?.firstElementChild as HTMLElement).style.fontSize).toBe("14px");
    // An instance's conditional parameter value is applied before the instance is expanded.
    const inner = text("Inside");
    const component = { id: "c1", name: "Box", root: column([inner]), exposedProps: [{ key: "label", label: "Label", target: { nodeId: inner.id, prop: "text" } }] };
    const instance = { ...(createWidgetNode("ComponentInstance") as WidgetNode), props: { componentId: "c1", overrides: {} }, propRules: { label: [{ when: eq("v2", 2), value: "Conditional label" }] } } as WidgetNode;
    const expanded = expandInstances({ components: [component] }, column([instance]), 0, (n) => applyPropRules(n, variables));
    expect(paint(expanded).container.textContent).toBe("Conditional label");
    expect(paint(expandInstances({ components: [component] }, column([instance]))).container.textContent).toBe("Inside");
  });
});
