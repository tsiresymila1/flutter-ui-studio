import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { addVariable, setScaffoldPart, setScaffoldVisibility } from "@/core/commands";
import { createProject, type PartVisibility, type ProjectDocument, type ScaffoldConditionTarget } from "@/core/document";
import { generateDart } from "./generate";

type Step = { ok: boolean; doc?: ProjectDocument; error?: unknown };
const ok = (r: unknown): ProjectDocument => {
  const s = r as Step;
  if (!s.ok || !s.doc) throw new Error(JSON.stringify(s.error));
  return s.doc;
};
const idOf = (d: ProjectDocument, name: string) => d.state?.variables.find((v) => v.name === name)?.id ?? "";
const flat = (s: string) => s.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/\[ /g, "[").replace(/,? \)/g, ")").replace(/,? \]/g, "]");
const when = (d: ProjectDocument, name = "admin", value: string | number | boolean = true): PartVisibility => ({ when: { type: "compare", left: { type: "variable", variableId: idOf(d, name) }, op: "eq", right: { type: "value", value } }, else: "remove" });
const screenFile = (doc: ProjectDocument) => generateDart(doc, { project: true }).files.find((f) => f.path.includes("/presentation/"))?.content ?? "";

function base(): { doc: ProjectDocument; screenId: string } {
  let doc = createProject("Chrome");
  doc = ok(addVariable(doc, { name: "admin", type: "bool", initial: false }));
  doc = ok(addVariable(doc, { name: "count", type: "int", initial: 0 }));
  const screenId = doc.screens[0].id;
  const parts: Record<string, unknown> = {
    appBar: { title: "Home", centerTitle: false, automaticallyImplyLeading: true, actions: [{ icon: "search" }, { icon: "settings", onPressed: { type: "back" } }], tabs: [{ label: "A" }, { label: "B", onTap: { type: "back" } }, { label: "C" }] },
    drawer: { title: "Menu", items: [{ icon: "home", label: "Home" }, { icon: "star", label: "Admin" }] },
    endDrawer: { title: "Filters", items: [{ icon: "star", label: "F1" }] },
    fab: { icon: "add", location: "endFloat" },
    bottomNav: { selectedIndex: 2, items: [{ icon: "home", label: "Home", onTap: { type: "back" } }, { icon: "search", label: "Search" }, { icon: "star", label: "Mine" }, { icon: "person", label: "Admin" }, { icon: "menu", label: "Last" }] },
  };
  for (const [part, value] of Object.entries(parts)) doc = ok(setScaffoldPart(doc, screenId, part as never, value));
  return { doc, screenId };
}
const withCondition = (doc: ProjectDocument, screenId: string, target: ScaffoldConditionTarget) => ok(setScaffoldVisibility(doc, screenId, target, when(doc)));

describe("conditional screen chrome codegen", () => {
  it("exports nothing extra without conditions", () => {
    const text = screenFile(base().doc);
    expect(text).not.toMatch(/ref\.watch|SizedBox\.shrink/);
    expect(flat(text)).toContain("selectedIndex: 2");
    expect(flat(text)).toContain("DefaultTabController(length: 3");
  });

  it("whole parts become `cond ? Part(...) : null` and read the variable with ref.watch", () => {
    for (const [target, part] of [
      [{ part: "appBar" }, "appBar: "],
      [{ part: "drawer" }, "drawer: "],
      [{ part: "endDrawer" }, "endDrawer: "],
      [{ part: "fab" }, "floatingActionButton: "],
      [{ part: "bottomNav" }, "bottomNavigationBar: "],
    ] as const) {
      const { doc, screenId } = base();
      const out = generateDart(withCondition(doc, screenId, target), { project: true });
      expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      const text = flat(out.files.find((f) => f.path.includes("/presentation/"))?.content ?? "");
      expect(text, part).toMatch(new RegExp(`${part}ref\\.watch\\(\\w+\\) == true \\? \\w[\\w.]*\\(.*: null`));
      expect(text).toContain("ConsumerWidget");
    }
  });

  it("app bar: collection-if for an action and a tab, conditional title, back button and tab count", () => {
    const initial = base();
    let doc = initial.doc;
    const screenId = initial.screenId;
    doc = withCondition(doc, screenId, { part: "appBar", list: "actions", index: 0 });
    doc = withCondition(doc, screenId, { part: "appBar", list: "tabs", index: 2 });
    doc = withCondition(doc, screenId, { part: "appBar", slot: "title" });
    doc = withCondition(doc, screenId, { part: "appBar", slot: "leading" });
    const text = flat(screenFile(doc));
    expect(text).toMatch(/actions: \[if \(ref\.watch\(\w+\) == true\) IconButton\(.*search.*\), IconButton\(/);
    expect(text).toMatch(/tabs: \[Tab\(text: 'A'\), Tab\(text: 'B'\), if \(ref\.watch\(\w+\) == true\) Tab\(text: 'C'\)\]/);
    expect(text).toMatch(/title: ref\.watch\(\w+\) == true \? Text\('Home'\) : null/);
    expect(text).toMatch(/automaticallyImplyLeading: ref\.watch\(\w+\) == true,/);
    // The controller length and the tap callbacks follow the tabs that are there.
    expect(text).toMatch(/DefaultTabController\(length: 2 \+ \(ref\.watch\(\w+\) == true \? 1 : 0\)/);
    expect(text).toMatch(/onTap: \(index\) => <VoidCallback\?>\[null, \(\) => .*, if \(ref\.watch\(\w+\) == true\) null\]\[index\]\?\.call\(\)/);
  });

  it("drawer: collection-if for the header and for items; end drawer likewise", () => {
    const initial = base();
    let doc = initial.doc;
    const screenId = initial.screenId;
    doc = withCondition(doc, screenId, { part: "drawer", slot: "header" });
    doc = withCondition(doc, screenId, { part: "drawer", list: "items", index: 1 });
    doc = withCondition(doc, screenId, { part: "endDrawer", list: "items", index: 0 });
    const text = flat(screenFile(doc));
    expect(text).toMatch(/children: \[if \(ref\.watch\(\w+\) == true\) DrawerHeader\(.*Menu.*\), ListTile\(.*Home.*\), if \(ref\.watch\(\w+\) == true\) ListTile\(.*Admin/);
    expect(text).toMatch(/endDrawer: Drawer\(.*children: \[DrawerHeader\(.*Filters.*\), if \(ref\.watch\(\w+\) == true\) ListTile/);
  });

  it("bottom navigation: collection-if destinations, callbacks over the shown items, and a selected index mapped over them", () => {
    const initial = base();
    let doc = initial.doc;
    const screenId = initial.screenId;
    doc = withCondition(doc, screenId, { part: "bottomNav", list: "items", index: 3 });
    expect(flat(screenFile(doc))).toMatch(/destinations: \[.*NavigationDestination\(.*Home.*\), .*Mine.*\), if \(ref\.watch\(\w+\) == true\) NavigationDestination\(.*Admin/);
    // Item 1 hidden while the third is selected: its position counts the shown items before it.
    doc = withCondition(doc, screenId, { part: "bottomNav", list: "items", index: 1 });
    const text = flat(screenFile(doc));
    expect(text).toMatch(/selectedIndex: 1 \+ \(ref\.watch\(\w+\) == true \? 1 : 0\),/);
    expect(text).toMatch(/onDestinationSelected: \(index\) => <VoidCallback\?>\[\(\) => .*, if \(ref\.watch\(\w+\) == true\) null, null, if \(ref\.watch\(\w+\) == true\) null, null\]\[index\]\?\.call\(\)/);
    // The selected item itself conditional: the first destination while it is hidden.
    doc = withCondition(doc, screenId, { part: "bottomNav", list: "items", index: 2 });
    expect(flat(screenFile(doc))).toMatch(/selectedIndex: ref\.watch\(\w+\) == true \? 1 \+ \(ref\.watch\(\w+\) == true \? 1 : 0\) : 0,/);
  });

  it("bottom app bar: whole bar and its buttons", () => {
    const initial = base();
    let doc = initial.doc;
    const screenId = initial.screenId;
    doc = ok(setScaffoldPart(doc, screenId, "bottomNav", undefined));
    doc = ok(setScaffoldPart(doc, screenId, "bottomAppBar", { notch: true, items: [{ icon: "menu" }, { icon: "search" }] }));
    doc = withCondition(doc, screenId, { part: "bottomAppBar", list: "items", index: 1 });
    doc = withCondition(doc, screenId, { part: "bottomAppBar" });
    const text = flat(screenFile(doc));
    expect(text).toMatch(/bottomNavigationBar: ref\.watch\(\w+\) == true \? BottomAppBar\(/);
    expect(text).toMatch(/children: \[IconButton\(.*\), if \(ref\.watch\(\w+\) == true\) IconButton\(/);
  });

  it("the generated screen keeps its docked button and location when the button is conditional", () => {
    const initial = base();
    let doc = initial.doc;
    const screenId = initial.screenId;
    doc = ok(setScaffoldPart(doc, screenId, "bottomNav", undefined));
    doc = ok(setScaffoldPart(doc, screenId, "bottomAppBar", { notch: true, items: [{ icon: "menu" }] }));
    doc = ok(setScaffoldPart(doc, screenId, "fab", { icon: "add", location: "centerDocked" }));
    doc = withCondition(doc, screenId, { part: "fab" });
    expect(flat(screenFile(doc))).toContain("floatingActionButtonLocation: FloatingActionButtonLocation.centerDocked");
  });
});

/** A screen with a condition on every part, slot and item (what `flutter analyze` is run on; see the dump test below). */
function everything(): ProjectDocument {
  const initial = base();
  let doc = initial.doc;
  const screenId = initial.screenId;
  const targets: ScaffoldConditionTarget[] = [
    { part: "appBar" },
    { part: "appBar", slot: "title" },
    { part: "appBar", slot: "leading" },
    { part: "appBar", list: "actions", index: 0 },
    { part: "appBar", list: "tabs", index: 2 },
    { part: "drawer" },
    { part: "drawer", slot: "header" },
    { part: "drawer", list: "items", index: 1 },
    { part: "endDrawer" },
    { part: "endDrawer", slot: "header" },
    { part: "endDrawer", list: "items", index: 0 },
    { part: "fab" },
    { part: "bottomNav" },
    { part: "bottomNav", list: "items", index: 1 },
    { part: "bottomNav", list: "items", index: 2 },
    { part: "bottomNav", list: "items", index: 3 },
  ];
  for (const t of targets) doc = withCondition(doc, screenId, t);
  return doc;
}

describe("every conditional part together", () => {
  it("exports without diagnostics", () => {
    expect(generateDart(everything(), { project: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("writes the sample to $DUMP_DIR (used to run flutter analyze on it; no-op otherwise)", () => {
    const out = process.env.DUMP_DIR;
    if (!out) return;
    for (const f of generateDart(everything(), { project: true }).files) {
      const path = join(out, f.path);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, f.content);
    }
  });
});
