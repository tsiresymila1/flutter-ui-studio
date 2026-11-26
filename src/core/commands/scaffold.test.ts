import { describe, expect, it } from "vitest";
import { generateDart } from "@/core/codegen";
import { createSampleProject, parseProject, scaffoldInsets, validateInvariants } from "@/core/document";
import { createShowcaseProject } from "@/core/document/showcase-fixture";
import { validateLayout } from "@/core/layout";
import { deleteScreen, setScaffoldPart } from "./screen-commands";

const doc = createShowcaseProject();
const dart = (d = doc, path = "lib/features/showcase/presentation/showcase_screen.dart") => generateDart(d).files.find((f) => f.path === path)?.content ?? "";

describe("scaffold document", () => {
  it("the showcase scaffold is valid and survives a save/load round trip", () => {
    expect(validateInvariants(doc)).toEqual([]);
    const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
    expect(parsed.ok && parsed.value.screens[0].scaffold?.appBar?.title).toBe("Showcase");
  });

  it("adds, replaces and removes a part; removing the last part drops the scaffold", () => {
    const base = createSampleProject();
    const added = setScaffoldPart(base, base.screens[0].id, "appBar", { title: "Home", centerTitle: true, automaticallyImplyLeading: true, actions: [] });
    if (!added.ok) throw new Error(added.error.message);
    expect(added.doc.screens[0].scaffold?.appBar?.title).toBe("Home");
    const removed = setScaffoldPart(added.doc, base.screens[0].id, "appBar", undefined);
    expect(removed.ok && removed.doc.screens[0].scaffold).toBeUndefined();
  });

  it("strips cleared optional fields so the stored JSON stays plain", () => {
    const id = doc.screens[0].id;
    const result = setScaffoldPart(doc, id, "fab", { icon: "add", location: "endFloat", label: undefined, onPressed: undefined });
    expect(result.ok && result.doc.screens[0].scaffold?.fab).toEqual({ icon: "add", location: "endFloat" });
  });

  it("enforces Flutter's NavigationBar rules", () => {
    const id = doc.screens[0].id;
    const item = { icon: "home", label: "Home" };
    expect(setScaffoldPart(doc, id, "bottomNav", { selectedIndex: 0, items: [item] }).ok).toBe(false); // needs >= 2 destinations
    expect(setScaffoldPart(doc, id, "bottomNav", { selectedIndex: 0, items: Array(6).fill(item) }).ok).toBe(false); // at most 5
    expect(setScaffoldPart(doc, id, "bottomNav", { selectedIndex: 2, items: [item, item] }).ok).toBe(false); // selected out of range
    expect(setScaffoldPart(doc, id, "bottomNav", { selectedIndex: 1, items: [item, item] }).ok).toBe(true);
  });

  it("rejects unknown icons, color tokens and screens", () => {
    const id = doc.screens[0].id;
    expect(setScaffoldPart(doc, id, "fab", { icon: "nope", location: "endFloat" }).ok).toBe(false);
    expect(setScaffoldPart(doc, id, "backgroundColor", { tokenId: "tok_missing" }).ok).toBe(false);
    const nav = setScaffoldPart(doc, id, "fab", { icon: "add", location: "endFloat", onPressed: { type: "navigate", screenId: "scr_nope", mode: "push" } });
    expect(nav.ok).toBe(false);
  });

  it("flags an imported document whose scaffold navigates to a missing screen", () => {
    const broken = structuredClone(doc);
    broken.screens = broken.screens.filter((s) => s.id !== "scr_details");
    expect(validateInvariants(broken).some((i) => i.path.endsWith("scaffold") && i.message.includes("scr_details"))).toBe(true);
  });

  it("deleting a screen clears scaffold navigation to it and keeps the rest", () => {
    const result = deleteScreen(doc, "scr_details");
    if (!result.ok) throw new Error(result.error.message);
    const sc = result.doc.screens[0].scaffold;
    expect(sc?.appBar?.actions[1].onPressed).toBeUndefined();
    expect(sc?.appBar?.actions[0].onPressed).toEqual({ type: "call", name: "onSearch" });
    expect(sc?.bottomNav?.items[1].onTap).toBeUndefined();
    expect(validateInvariants(result.doc)).toEqual([]);
  });
});

describe("scaffold layout", () => {
  it("reserves the app bar and bottom bar heights", () => {
    expect(scaffoldInsets(undefined)).toEqual({ top: 0, bottom: 0 });
    expect(scaffoldInsets(doc.screens[0].scaffold)).toEqual({ top: 130, bottom: 80 }); // 56 app bar + 74 tab bar (a tab has an icon and a label: Flutter measured 130)
    const textTabs = { appBar: { title: "T", centerTitle: false, automaticallyImplyLeading: true, actions: [], tabs: [{ label: "A" }, { label: "B" }] } };
    expect(scaffoldInsets(textTabs).top).toBe(104); // 56 + 48 for text-only tabs
  });

  it("makes a fixed-height child overflow once the chrome takes its room", () => {
    const tall = createSampleProject();
    tall.screens[0].root.children = [{ id: "tall", type: "SizedBox", props: { height: 700 }, children: [] }];
    const overflows = (d: typeof tall) => validateLayout(d).filter((x) => x.code.includes("overflow")).length;
    expect(overflows(tall)).toBe(0); // 852 - 44 - 34 = 774 >= 700
    tall.screens[0].scaffold = {
      appBar: { title: "T", centerTitle: false, automaticallyImplyLeading: true, actions: [] },
      bottomNav: { selectedIndex: 0, items: [{ icon: "home", label: "A" }, { icon: "star", label: "B" }] },
    };
    expect(overflows(tall)).toBeGreaterThan(0); // 774 - 56 - 80 = 638 < 700
  });
});

describe("scaffold codegen", () => {
  it("emits the Material widgets in the matching Scaffold slots", () => {
    const src = dart();
    expect(src).toContain("backgroundColor: AppColors.surface");
    expect(src).toContain("appBar: AppBar(");
    expect(src).toContain("centerTitle: true");
    expect(src).toContain("drawer: Drawer(");
    expect(src).toContain("FloatingActionButton.extended(");
    expect(src).toContain("bottomNavigationBar: NavigationBar(");
    expect(src).toContain("NavigationDestination(icon: Icon(Icons.search), label: 'Details')");
    expect(src).toContain("<VoidCallback?>[() => context.pushReplacement('/'), () => context.pushReplacement('/details'), () => onProfileTab(ref)][index]?.call()");
  });

  it("exports icon color, size and the selected icon of navigation destinations", () => {
    const src = dart();
    expect(src).toContain("icon: Icon(Icons.search, size: 28, color: AppColors.primary)");
    expect(src).toContain("selectedIcon: Icon(Icons.dashboard)");
  });

  it("exports a styled title Text for the app bar and the drawer header", () => {
    const src = dart().replace(/\s+/g, " ").replace(/\(\s/g, "(").replace(/,\s?\)/g, ")");
    expect(src).toContain("title: Text('Showcase', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: AppColors.primary))");
    expect(src).toContain("DrawerHeader(child: Text('Menu', style: AppTextStyles.title.copyWith(fontSize: 26)))");
  });

  it("validates title text style tokens separately from color tokens", () => {
    const id = doc.screens[0].id;
    const appBar = { ...doc.screens[0].scaffold?.appBar, titleStyle: { tokenId: "tok_nope" } };
    expect(setScaffoldPart(doc, id, "appBar", appBar).ok).toBe(false);
    // `tok_title` is a text style (not a color token) and is accepted as a title style.
    expect(setScaffoldPart(doc, id, "appBar", { ...appBar, titleStyle: { tokenId: "tok_title" } }).ok).toBe(true);
  });

  it("closes the drawer before running an item's action", () => {
    expect(dart()).toContain("onTap: () { Navigator.of(context).pop(); onOpenSettings(ref); }");
  });

  it("generates stubs for functions called from the scaffold and no diagnostics", () => {
    expect(generateDart(doc).diagnostics).toEqual([]);
    const stubs = dart(doc, "lib/features/showcase/application/showcase_actions.dart");
    for (const name of ["onSearch", "onOpenSettings", "onProfileTab", "onCreate"]) expect(stubs).toContain(`void ${name}(WidgetRef ref) {`);
  });

  it("a screen without scaffold keeps the plain Scaffold(body: ...)", () => {
    const sample = createSampleProject();
    expect(dart(sample, "lib/features/home/presentation/home_screen.dart")).toMatch(/Scaffold\(\s*body:/);
  });
});

describe("theme color roles", () => {
  it("exports a role as Theme.of(context).colorScheme.<role>", () => {
    const src = dart();
    expect(src).toContain("backgroundColor: Theme.of(context).colorScheme.tertiaryContainer");
    expect(src).toContain("activeColor: Theme.of(context).colorScheme.tertiary");
  });

  it("resolves a role through the scheme, which follows the seed", async () => {
    const { resolveColorHex } = await import("@/core/document");
    const { schemeFromSeed } = await import("@/core/theme");
    const role = { role: "primary" } as const;
    expect(resolveColorHex(role, doc.theme, undefined)).toBeUndefined();
    const purple = resolveColorHex(role, doc.theme, schemeFromSeed("#6750A4", false));
    const teal = resolveColorHex(role, doc.theme, schemeFromSeed("#00796B", false));
    expect(purple).toBe("#65558F");
    expect(teal).not.toBe(purple);
  });

  it("rejects roles where Dart needs a constant: theme text styles and component parameter defaults", async () => {
    const { updateTextStyleToken, setNodeProp, exposeComponentProp } = await import("./index");
    expect(updateTextStyleToken(doc, "tok_title", { style: { color: { role: "primary" } } }).ok).toBe(false);
    const bad = structuredClone(doc);
    bad.theme.textStyles[0].style.color = { role: "primary" };
    expect(validateInvariants(bad).some((i) => i.message.includes("color role"))).toBe(true);
    const withRole = setNodeProp(doc, "pc-price", "style.color", { role: "primary" });
    if (!withRole.ok) throw new Error(withRole.error.message);
    const exposed = exposeComponentProp(withRole.doc, "cmp_product", { nodeId: "pc-price", prop: "style.color" });
    expect(exposed.ok).toBe(false);
    expect(!exposed.ok && exposed.error.message).toContain("theme color role");
  });
});

describe("tabs, end drawer and bottom app bar", () => {
  const profile = createShowcaseProject();
  const showcaseSrc = () => dart(profile).replace(/\s+/g, " ");
  const profileSrc = () => dart(profile, "lib/features/profile/presentation/profile_screen.dart").replace(/\s+/g, " ");

  it("exports a TabBar under a DefaultTabController, with an indexed onTap", () => {
    expect(showcaseSrc()).toContain("return DefaultTabController( length: 3, child: Scaffold(");
    expect(showcaseSrc()).toContain("bottom: TabBar( isScrollable: true, onTap: (index) => <VoidCallback?>[() => context.pushReplacement('/'), () => context.push('/settings/profile'), () => onHelpTab(ref)][index]?.call(),");
    expect(showcaseSrc()).toContain("Tab(text: 'Home', icon: Icon(Icons.home))");
  });

  it("exports endDrawer, BottomAppBar with a notch and a docked FAB", () => {
    expect(showcaseSrc()).toContain("endDrawer: Drawer(");
    expect(profileSrc()).toContain("bottomNavigationBar: BottomAppBar( shape: CircularNotchedRectangle(), notchMargin: 6,");
    expect(profileSrc()).toContain("floatingActionButtonLocation: FloatingActionButtonLocation.centerDocked");
    expect(profileSrc()).toContain("MainAxisAlignment.spaceAround");
    expect(generateDart(profile).diagnostics).toEqual([]);
  });

  it("enforces one bottom slot and docked-needs-bottom-app-bar", () => {
    const id = "scr_profile";
    const nav = { selectedIndex: 0, items: [{ icon: "home", label: "A" }, { icon: "star", label: "B" }] };
    expect(setScaffoldPart(profile, id, "bottomNav", nav).ok).toBe(false); // already has a bottom app bar
    const noBar = setScaffoldPart(profile, id, "bottomAppBar", undefined);
    expect(noBar.ok).toBe(false); // the docked FAB would be left without a bar
    const floating = setScaffoldPart(profile, id, "fab", { icon: "add", location: "endFloat" });
    if (!floating.ok) throw new Error(floating.error.message);
    expect(setScaffoldPart(floating.doc, id, "bottomAppBar", undefined).ok).toBe(true);
    expect(setScaffoldPart(profile, "scr_details", "fab", { icon: "edit", location: "endDocked" }).ok).toBe(false);
  });

  it("requires 2-8 tabs and reserves the tab bar height on the canvas", () => {
    const base = profile.screens[0].scaffold?.appBar;
    expect(setScaffoldPart(profile, "scr_showcase", "appBar", { ...base, tabs: [{ label: "Only" }] }).ok).toBe(false);
    expect(setScaffoldPart(profile, "scr_showcase", "appBar", { ...base, tabs: Array(9).fill({ label: "T" }) }).ok).toBe(false);
    expect(scaffoldInsets(profile.screens.find((s) => s.id === "scr_profile")?.scaffold)).toEqual({ top: 0, bottom: 80 });
  });

  it("clears navigation from tabs and bottom app bar buttons when a screen is deleted", () => {
    const result = deleteScreen(profile, "scr_profile");
    if (!result.ok) throw new Error(result.error.message);
    expect(result.doc.screens[0].scaffold?.appBar?.tabs?.[1].onTap).toBeUndefined();
    expect(validateInvariants(result.doc)).toEqual([]);
  });
});
