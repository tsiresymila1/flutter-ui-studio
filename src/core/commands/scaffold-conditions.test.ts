import { describe, expect, it } from "vitest";
import { addScreen, addVariable, createHistory, deleteVariable, pushHistory, redo, setScaffoldPart, setScaffoldVisibility, undo } from "@/core/commands";
import {
  applyScaffoldConditions,
  createProject,
  evaluateCondition,
  getConditionOf,
  parseProject,
  scaffoldConditionTargets,
  scaffoldSchema,
  serializeProject,
  validateInvariants,
  visibleSelectedIndex,
  type Condition,
  type PartVisibility,
  type ProjectDocument,
  type ScaffoldConditionTarget,
} from "@/core/document";

type Step = { ok: boolean; doc?: ProjectDocument; error?: { message: string } };
const ok = (r: unknown): ProjectDocument => {
  const s = r as Step;
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const err = (r: unknown): string => {
  const s = r as Step;
  if (s.ok) throw new Error("expected a failure");
  return s.error?.message ?? "";
};
const idOf = (d: ProjectDocument, name: string) => d.state?.variables.find((v) => v.name === name)?.id ?? "";
const eq = (d: ProjectDocument, name: string, value: string | number | boolean): PartVisibility => ({ when: { type: "compare", left: { type: "variable", variableId: idOf(d, name) }, op: "eq", right: { type: "value", value } }, else: "remove" });

/** A screen with every part and a few items in each list. */
function setup() {
  let doc = createProject("Chrome");
  doc = ok(addVariable(doc, { name: "admin", type: "bool", initial: false }));
  doc = ok(addVariable(doc, { name: "count", type: "int", initial: 0 }));
  const screenId = doc.screens[0].id;
  const parts: Record<string, unknown> = {
    appBar: { title: "Home", centerTitle: false, automaticallyImplyLeading: true, actions: [{ icon: "search" }, { icon: "settings" }], tabs: [{ label: "A" }, { label: "B" }, { label: "C" }] },
    drawer: { title: "Menu", items: [{ icon: "home", label: "Home" }, { icon: "star", label: "Admin" }] },
    endDrawer: { title: "Filters", items: [{ icon: "star", label: "F1" }] },
    fab: { icon: "add", location: "endFloat" },
    bottomNav: { selectedIndex: 1, items: [{ icon: "home", label: "Home" }, { icon: "search", label: "Search" }, { icon: "star", label: "Admin" }] },
  };
  for (const [part, value] of Object.entries(parts)) doc = ok(setScaffoldPart(doc, screenId, part as never, value));
  return { doc, screenId };
}

describe("scaffold conditions: model", () => {
  it("accepts visibleWhen on every part and item, and rejects keepSpace (nothing to keep)", () => {
    const { doc } = setup();
    const vis = eq(doc, "admin", true);
    const scaffold = {
      appBar: { title: "T", centerTitle: false, automaticallyImplyLeading: true, visibleWhen: vis, titleVisibleWhen: vis, leadingVisibleWhen: vis, actions: [{ icon: "search", visibleWhen: vis }], tabs: [{ label: "A" }, { label: "B", visibleWhen: vis }] },
      drawer: { title: "M", visibleWhen: vis, headerVisibleWhen: vis, items: [{ icon: "home", label: "H", visibleWhen: vis }] },
      fab: { icon: "add", location: "endFloat", visibleWhen: vis },
    };
    expect(scaffoldSchema.safeParse(scaffold).success).toBe(true);
    expect(scaffoldSchema.safeParse({ fab: { icon: "add", location: "endFloat", visibleWhen: { ...vis, else: "keepSpace" } } }).success).toBe(false);
  });

  it("keeps the navigation bar valid: at least 2 items stay unconditional, and so does one tab", () => {
    const { doc } = setup();
    const vis = eq(doc, "admin", true);
    const item = (extra: object = {}) => ({ icon: "home", label: "x", ...extra });
    expect(scaffoldSchema.safeParse({ bottomNav: { selectedIndex: 0, items: [item(), item({ visibleWhen: vis })] } }).success).toBe(false);
    expect(scaffoldSchema.safeParse({ bottomNav: { selectedIndex: 0, items: [item(), item(), item({ visibleWhen: vis })] } }).success).toBe(true);
    const tab = (extra: object = {}) => ({ label: "t", ...extra });
    expect(scaffoldSchema.safeParse({ appBar: { title: "", centerTitle: false, automaticallyImplyLeading: true, tabs: [tab({ visibleWhen: vis }), tab({ visibleWhen: vis })] } }).success).toBe(false);
  });

  it("lists every condition and finds it by target", () => {
    const { doc, screenId } = setup();
    let d = ok(setScaffoldVisibility(doc, screenId, { part: "appBar" }, eq(doc, "admin", true)));
    d = ok(setScaffoldVisibility(d, screenId, { part: "bottomNav", list: "items", index: 2 }, eq(doc, "admin", true)));
    expect(scaffoldConditionTargets(d.screens[0].scaffold)).toEqual([{ part: "appBar" }, { part: "bottomNav", list: "items", index: 2 }]);
    expect(getConditionOf(d.screens[0].scaffold, { part: "bottomNav", list: "items", index: 2 })?.else).toBe("remove");
    expect(getConditionOf(d.screens[0].scaffold, { part: "bottomNav", list: "items", index: 0 })).toBeUndefined();
  });

  it("survives a save/load round trip and passes the document invariants", () => {
    const { doc, screenId } = setup();
    const d = ok(setScaffoldVisibility(doc, screenId, { part: "drawer", slot: "header" }, eq(doc, "count", 3)));
    const parsed = parseProject(JSON.parse(JSON.stringify(serializeProject(d))));
    expect(parsed.ok && getConditionOf(parsed.value.screens[0].scaffold, { part: "drawer", slot: "header" })).toBeDefined();
    expect(validateInvariants(d)).toEqual([]);
  });
});

describe("setScaffoldVisibility", () => {
  const targets: ScaffoldConditionTarget[] = [
    { part: "appBar" },
    { part: "appBar", slot: "title" },
    { part: "appBar", slot: "leading" },
    { part: "appBar", list: "actions", index: 1 },
    { part: "appBar", list: "tabs", index: 2 },
    { part: "drawer" },
    { part: "drawer", slot: "header" },
    { part: "drawer", list: "items", index: 1 },
    { part: "endDrawer" },
    { part: "endDrawer", slot: "header" },
    { part: "endDrawer", list: "items", index: 0 },
    { part: "fab" },
    { part: "bottomNav" },
    { part: "bottomNav", list: "items", index: 2 },
  ];

  it.each(targets)("sets and clears the condition of %j, undoably", (target) => {
    const { doc, screenId } = setup();
    const vis = eq(doc, "admin", true);
    const set = ok(setScaffoldVisibility(doc, screenId, target, vis));
    expect(getConditionOf(set.screens[0].scaffold, target)).toEqual(vis);
    let h = pushHistory(createHistory(doc), set, { label: "x" });
    h = undo(h);
    expect(getConditionOf(h.present.screens[0].scaffold, target)).toBeUndefined();
    h = redo(h);
    expect(getConditionOf(h.present.screens[0].scaffold, target)).toEqual(vis);
    const cleared = ok(setScaffoldVisibility(set, screenId, target, undefined));
    expect(getConditionOf(cleared.screens[0].scaffold, target)).toBeUndefined();
  });

  it("sets the bottom app bar's and one of its buttons' conditions", () => {
    let { doc } = setup();
    const screenId = doc.screens[0].id;
    doc = ok(setScaffoldPart(doc, screenId, "bottomNav", undefined));
    doc = ok(setScaffoldPart(doc, screenId, "bottomAppBar", { notch: true, items: [{ icon: "menu" }, { icon: "search" }] }));
    const d = ok(setScaffoldVisibility(doc, screenId, { part: "bottomAppBar", list: "items", index: 1 }, eq(doc, "admin", true)));
    expect(getConditionOf(d.screens[0].scaffold, { part: "bottomAppBar", list: "items", index: 1 })).toBeDefined();
    expect(getConditionOf(ok(setScaffoldVisibility(d, screenId, { part: "bottomAppBar" }, eq(doc, "admin", true))).screens[0].scaffold, { part: "bottomAppBar" })).toBeDefined();
  });

  it("validates like a widget condition: unknown variables, incomparable types, flow-only operands, scope", () => {
    const { doc, screenId } = setup();
    const t = { part: "fab" } as const;
    const withWhen = (when: Condition): PartVisibility => ({ when, else: "remove" });
    expect(err(setScaffoldVisibility(doc, screenId, t, withWhen({ type: "compare", left: { type: "variable", variableId: "nope" }, op: "eq", right: { type: "value", value: 1 } })))).toMatch(/unknown variable/);
    expect(err(setScaffoldVisibility(doc, screenId, t, withWhen({ type: "compare", left: { type: "variable", variableId: idOf(doc, "admin") }, op: "lt", right: { type: "value", value: 1 } })))).toMatch(/Cannot compare/);
    expect(err(setScaffoldVisibility(doc, screenId, t, withWhen({ type: "compare", left: { type: "event" }, op: "eq", right: { type: "value", value: 1 } })))).toMatch(/only compare variables/);
    // A variable that belongs to another screen is out of scope.
    let d = ok(addScreen(doc, { name: "Other" }));
    const otherId = d.screens[1].id;
    d = ok(addVariable(d, { name: "mine", type: "bool", initial: true, scope: { type: "screen", screenId: otherId } }));
    expect(err(setScaffoldVisibility(d, screenId, t, eq(d, "mine", true)))).toMatch(/screen|scope|available/i);
    d = ok(setScaffoldPart(d, otherId, "fab", { icon: "add", location: "endFloat" }));
    expect(ok(setScaffoldVisibility(d, otherId, t, eq(d, "mine", true))).screens[1].scaffold?.fab?.visibleWhen).toBeDefined();
  });

  it("fails for a part or item that does not exist, and cannot break the nav-bar minimum", () => {
    const { doc, screenId } = setup();
    expect(err(setScaffoldVisibility(doc, screenId, { part: "bottomNav", list: "items", index: 9 }, eq(doc, "admin", true)))).toMatch(/does not exist/);
    expect(err(setScaffoldVisibility(doc, "nope", { part: "fab" }, eq(doc, "admin", true)))).toMatch(/not found/);
    let d = ok(setScaffoldVisibility(doc, screenId, { part: "bottomNav", list: "items", index: 2 }, eq(doc, "admin", true)));
    expect(err(setScaffoldVisibility(d, screenId, { part: "bottomNav", list: "items", index: 1 }, eq(doc, "admin", true)))).toMatch(/at least 2/);
    d = ok(setScaffoldPart(d, screenId, "fab", undefined));
    expect(err(setScaffoldVisibility(d, screenId, { part: "fab" }, eq(doc, "admin", true)))).toMatch(/no floating/i);
  });

  it("blocks deleting a variable a condition still uses", () => {
    const { doc, screenId } = setup();
    const d = ok(setScaffoldVisibility(doc, screenId, { part: "fab" }, eq(doc, "admin", true)));
    expect(err(deleteVariable(d, idOf(d, "admin")))).toBeTruthy();
  });
});

describe("applyScaffoldConditions (what the canvas shows)", () => {
  const holds = (flag: boolean) => (c: Condition) => evaluateCondition(c, { variable: () => flag });
  const cond = (): PartVisibility => ({ when: { type: "compare", left: { type: "variable", variableId: "v" }, op: "eq", right: { type: "value", value: true } }, else: "remove" });

  it("removes failing parts and items, and keeps what holds", () => {
    const { doc } = setup();
    const scaffold = structuredClone(doc.screens[0].scaffold)!;
    scaffold.fab = { ...scaffold.fab!, visibleWhen: cond() };
    scaffold.appBar = { ...scaffold.appBar!, actions: [{ icon: "search" }, { icon: "settings", visibleWhen: cond() }], titleVisibleWhen: cond(), leadingVisibleWhen: cond() };
    scaffold.drawer = { ...scaffold.drawer!, headerVisibleWhen: cond(), items: [{ icon: "home", label: "Home" }, { icon: "star", label: "Admin", visibleWhen: cond() }] };
    scaffold.endDrawer = { ...scaffold.endDrawer!, visibleWhen: cond() };
    const hidden = applyScaffoldConditions(scaffold, holds(false));
    expect(hidden.fab).toBeUndefined();
    expect(hidden.endDrawer).toBeUndefined();
    expect(hidden.appBar?.actions).toHaveLength(1);
    expect(hidden.appBar?.title).toBe("");
    expect(hidden.appBar?.automaticallyImplyLeading).toBe(false);
    expect(hidden.drawer?.items).toHaveLength(1);
    expect(hidden.drawer?.title).toBe("");
    const shown = applyScaffoldConditions(scaffold, holds(true));
    expect(shown.fab).toBeDefined();
    expect(shown.appBar?.actions).toHaveLength(2);
    expect(shown.appBar?.title).toBe("Home");
    expect(scaffold.fab?.visibleWhen).toBeDefined(); // the input is not touched
  });

  it("keeps the selected bottom navigation index on the same destination while items come and go", () => {
    expect(visibleSelectedIndex([true, false, true], 2)).toBe(1);
    expect(visibleSelectedIndex([true, false, true], 0)).toBe(0);
    expect(visibleSelectedIndex([true, false, true], 1)).toBe(0); // the selected one is hidden: the first shown
    const nav = { selectedIndex: 2, items: [{ icon: "home", label: "A" }, { icon: "star", label: "B", visibleWhen: cond() }, { icon: "star", label: "C" }, { icon: "star", label: "D" }] } as never;
    const out = applyScaffoldConditions({ bottomNav: nav }, holds(false));
    expect(out.bottomNav?.items.map((i) => i.label)).toEqual(["A", "C", "D"]);
    expect(out.bottomNav?.selectedIndex).toBe(1); // C
  });
});
