import { flowIsEmpty, withoutNavigateNodes } from "./flow-graph";
import { flowActionSchema, type FlowAction } from "./flow-model";
import { z } from "zod";
import { iconNameSchema } from "./icons";
import type { ObjectField, PropertyControl } from "./registry";
import { actionSchema, colorValueSchema, textStyleSchema } from "./values";
import { partVisibilitySchema, propElseSchema, propRulesSchema } from "./visibility";
import { SAFE_AREA } from "../layout/constants";

/**
 * Screen chrome that Flutter puts in `Scaffold` slots. Structured data rather than widget trees: each part has a
 * fixed shape, so it can be validated, edited in one inspector and exported as the matching Material widget.
 */

const optionalColor = colorValueSchema.optional();
/** Conditional UI: the part (or item) is shown only while the condition holds; otherwise it is left out of the generated code. */
const visibleWhen = partVisibilitySchema.optional();

export const appBarActionSchema = z.strictObject({
  icon: iconNameSchema,
  /** `Icon(color:, size:)`; unset follows the app bar's foreground color and the default 24. */
  color: optionalColor,
  size: z.number().positive().optional(),
  tooltip: z.string().optional(),
  onPressed: actionSchema.optional(),
  visibleWhen,
});

/** One `TabBar` tab: its taps run an action (the body is not switched; use it for navigation or app logic). */
export const tabSchema = z.strictObject({ label: z.string().min(1), icon: iconNameSchema.optional(), onTap: actionSchema.optional(), visibleWhen });

export const appBarSchema = z
  .strictObject({
    title: z.string(),
    /** Style of the title `Text` (theme text style and/or explicit fields). */
    titleStyle: textStyleSchema.optional(),
    centerTitle: z.boolean(),
    /** Flutter shows a back/menu button on its own when the screen can pop or has a drawer. */
    automaticallyImplyLeading: z.boolean(),
    backgroundColor: optionalColor,
    foregroundColor: optionalColor,
    elevation: z.number().min(0).optional(),
    actions: z.array(appBarActionSchema).max(4).default([]),
    /** Shows a `TabBar` under the title (wraps the screen in a `DefaultTabController`). */
    tabs: z.array(tabSchema).min(2).max(8).optional(),
    tabsScrollable: z.boolean().optional(),
    visibleWhen,
    /** The title `Text` is shown only while this holds. */
    titleVisibleWhen: visibleWhen,
    /** The automatic back/menu button is shown only while this holds (only meaningful with `automaticallyImplyLeading`). */
    leadingVisibleWhen: visibleWhen,
  })
  // The TabBar needs at least one tab at all times (its controller length follows the visible tabs).
  .refine((p) => !p.tabs || p.tabs.some((t) => !t.visibleWhen), { message: "Keep at least one tab without a condition", path: ["tabs"] });

export const navItemSchema = z.strictObject({
  icon: iconNameSchema,
  iconColor: optionalColor,
  iconSize: z.number().positive().optional(),
  label: z.string().min(1),
  onTap: actionSchema.optional(),
  visibleWhen,
});

/** A bottom navigation destination: like a drawer item, plus the icon shown while it is selected (`selectedIcon`). */
export const bottomNavItemSchema = navItemSchema.extend({ selectedIcon: iconNameSchema.optional() });

export const bottomNavSchema = z
  .strictObject({
    // Flutter asserts: a NavigationBar needs 2..5 destinations.
    items: z.array(bottomNavItemSchema).min(2).max(5),
    selectedIndex: z.number().int().min(0),
    backgroundColor: optionalColor,
    visibleWhen,
  })
  .refine((p) => p.selectedIndex < p.items.length, { message: "selectedIndex must point at an item", path: ["selectedIndex"] })
  // NavigationBar asserts 2+ destinations: with items that come and go, two must always be there.
  .refine((p) => p.items.filter((i) => !i.visibleWhen).length >= 2, { message: "Keep at least 2 items without a condition (a navigation bar needs 2 destinations)", path: ["items"] });

/** A custom widget written in Dart occupies the whole `bottomNavigationBar` slot (e.g. an animated bar from a package). */
export const customBottomBarSchema = z.strictObject({
  /** Empty until the user picks one; an unconfigured bar exports nothing. */
  widgetId: z.string(),
  values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null(), actionSchema])).default({}),
});

export const bottomAppBarSchema = z.strictObject({
  items: z.array(z.strictObject({ icon: iconNameSchema, iconColor: optionalColor, tooltip: z.string().optional(), onPressed: actionSchema.optional(), visibleWhen })).min(1).max(5),
  /** Cuts a notch for a docked floating action button. */
  notch: z.boolean(),
  backgroundColor: optionalColor,
  visibleWhen,
});

export const fabSchema = z.strictObject({
  icon: iconNameSchema,
  iconSize: z.number().positive().optional(),
  /** When set, the button is `FloatingActionButton.extended`. */
  label: z.string().min(1).optional(),
  /** `*Docked` sits in the bottom app bar and needs one. */
  location: z.enum(["endFloat", "centerFloat", "endDocked", "centerDocked"]),
  backgroundColor: optionalColor,
  foregroundColor: optionalColor,
  onPressed: actionSchema.optional(),
  visibleWhen,
});

export const drawerSchema = z.strictObject({
  title: z.string(),
  titleStyle: textStyleSchema.optional(),
  items: z.array(navItemSchema).max(10).default([]),
  visibleWhen,
  /** The header (`DrawerHeader` with the title) is shown only while this holds. */
  headerVisibleWhen: visibleWhen,
});

/** The system status bar: icon brightness (`auto` leaves Flutter's choice) and, on Android, its color. Exported as `AnnotatedRegion<SystemUiOverlayStyle>`. */
export const statusBarSchema = z.strictObject({ icons: z.enum(["auto", "light", "dark"]), color: optionalColor });
/** Whether the body keeps clear of the status bar (`top`) and the home indicator (`bottom`): `SafeArea(top:, bottom:)`. */
export const safeAreaSchema = z.strictObject({ top: z.boolean(), bottom: z.boolean() });

export const scaffoldSchema = z
  .strictObject({
    /** Runs once when the screen opens (`initState`, after the first frame): a flow. */
    onLoad: flowActionSchema.optional(),
    /** Runs when the screen is removed (`State.dispose`). Restricted to steps that need no `BuildContext` (see `disposeFlowError`). */
    onDispose: flowActionSchema.optional(),
    /** Runs when the app returns to the foreground (`AppLifecycleState.resumed`). */
    onResume: flowActionSchema.optional(),
    /** Runs when the app leaves the foreground (`paused` / `inactive`). */
    onPause: flowActionSchema.optional(),
    /** Runs on pull-to-refresh (`RefreshIndicator`); the screen body should scroll. */
    onRefresh: flowActionSchema.optional(),
    statusBar: statusBarSchema.optional(),
    safeArea: safeAreaSchema.optional(),
    appBar: appBarSchema.optional(),
    bottomNav: bottomNavSchema.optional(),
    bottomAppBar: bottomAppBarSchema.optional(),
    customBottomBar: customBottomBarSchema.optional(),
    fab: fabSchema.optional(),
    drawer: drawerSchema.optional(),
    endDrawer: drawerSchema.optional(),
    backgroundColor: optionalColor,
    /** Conditional values of the chrome: `appBar.title`, `appBar.actions.0.color`, `bottomNav.items.1.label`, `backgroundColor`... (first matching rule wins). */
    propRules: propRulesSchema.optional(),
    propElse: propElseSchema.optional(),
  })
  // A Scaffold has one bottomNavigationBar slot.
  .refine((s) => !(s.bottomNav && s.bottomAppBar), { message: "Use either a bottom navigation or a bottom app bar, not both", path: ["bottomAppBar"] })
  .refine((s) => !s.customBottomBar || !(s.bottomNav || s.bottomAppBar), { message: "Use one bottom slot: navigation, app bar, or a custom widget", path: ["customBottomBar"] })
  .refine((s) => !(s.fab && s.fab.location.endsWith("Docked")) || Boolean(s.bottomAppBar), { message: "A docked floating button needs a bottom app bar", path: ["fab", "location"] });

export type AppBarConfig = z.infer<typeof appBarSchema>;
export type BottomNavConfig = z.infer<typeof bottomNavSchema>;
export type FabConfig = z.infer<typeof fabSchema>;
export type BottomAppBarConfig = z.infer<typeof bottomAppBarSchema>;
export type DrawerConfig = z.infer<typeof drawerSchema>;
export type NavItem = z.infer<typeof navItemSchema>;
export type BottomNavItem = z.infer<typeof bottomNavItemSchema>;
export type ScaffoldConfig = z.infer<typeof scaffoldSchema>;
export type ScaffoldPart = Exclude<keyof ScaffoldConfig, "propRules" | "propElse">;

/** Screen events: scaffold parts that hold a flow. */
export const SCREEN_EVENTS = ["onLoad", "onDispose", "onResume", "onPause", "onRefresh"] as const;
export type ScreenEventPart = (typeof SCREEN_EVENTS)[number];
export const SCREEN_EVENT_LABELS: Record<ScreenEventPart, string> = {
  onLoad: "On load",
  onDispose: "On dispose",
  onResume: "On resume",
  onPause: "On pause",
  onRefresh: "On refresh",
};

/** Simulated heights (px) of the chrome, shared by the canvas and the layout validator. */
export const APP_BAR_HEIGHT = 56;
export const NAV_BAR_HEIGHT = 80;
export const TAB_BAR_HEIGHT = 48;
/** A tab with an icon and a label is taller (Flutter: 72 + the 2px indicator), and the tallest tab sets the bar's height. */
export const TAB_BAR_HEIGHT_WITH_ICONS = 74;
export const tabBarHeight = (tabs: readonly { icon?: string }[] | undefined): number => (tabs?.some((t) => t.icon) ? TAB_BAR_HEIGHT_WITH_ICONS : TAB_BAR_HEIGHT);

/**
 * Space the simulated device keeps free around the body for the status bar and home indicator. An app bar or a bottom
 * bar handles its own safe area, so only a screen without them can opt out (`safeArea`).
 */
export function safeInsets(scaffold: ScaffoldConfig | undefined): { top: number; bottom: number } {
  return {
    top: scaffold?.appBar || scaffold?.safeArea?.top !== false ? SAFE_AREA.top : 0,
    bottom: scaffold?.bottomNav || scaffold?.bottomAppBar || scaffold?.customBottomBar || scaffold?.safeArea?.bottom !== false ? SAFE_AREA.bottom : 0,
  };
}

export function scaffoldInsets(scaffold: ScaffoldConfig | undefined): { top: number; bottom: number } {
  return {
    top: scaffold?.appBar ? APP_BAR_HEIGHT + (scaffold.appBar.tabs ? tabBarHeight(scaffold.appBar.tabs) : 0) : 0,
    bottom: scaffold?.bottomNav || scaffold?.bottomAppBar ? NAV_BAR_HEIGHT : 0,
  };
}

/* ------------------------------------------------------------- editing */

const icon = (): PropertyControl => ({ kind: "icon" });
const text: PropertyControl = { kind: "text" };
const bool: PropertyControl = { kind: "boolean" };
const color: PropertyControl = { kind: "color" };

const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => ({ value: w, label: String(w) }));

/** Editable fields of a `TextStyle` (title text of the app bar and the drawer header). */
export const TEXT_STYLE_FIELDS: ObjectField[] = [
  { key: "tokenId", label: "Theme style", control: { kind: "textStyleToken" } },
  { key: "fontSize", label: "Size", control: { kind: "number", min: 1, step: 1 }, optional: true, initial: 22 },
  { key: "fontWeight", label: "Weight", control: { kind: "select", options: WEIGHTS }, optional: true, initial: 500 },
  { key: "fontStyle", label: "Style", control: { kind: "select", options: [{ value: "normal", label: "normal" }, { value: "italic", label: "italic" }] }, optional: true, initial: "normal" },
  { key: "color", label: "Color", control: color, optional: true, initial: { hex: "#1C1B1F" } },
  { key: "fontFamily", label: "Font", control: text, optional: true, initial: "Roboto" },
  { key: "letterSpacing", label: "Letter space", control: { kind: "number", step: 0.1 }, optional: true, initial: 0 },
  {
    key: "decoration",
    label: "Decoration",
    control: { kind: "select", options: ["none", "underline", "overline", "lineThrough"].map((d) => ({ value: d, label: d })) },
    optional: true,
    initial: "underline",
  },
];

const NAV_ITEM_FIELDS: ObjectField[] = [
  { key: "icon", label: "Icon", control: icon() },
  { key: "iconColor", label: "Icon color", control: color, optional: true, initial: { hex: "#1C1B1F" } },
  { key: "iconSize", label: "Icon size", control: { kind: "number", min: 8, step: 1 }, optional: true, initial: 24 },
  { key: "label", label: "Label", control: text },
  { key: "onTap", label: "On tap", control: { kind: "action", allow: "any" }, optional: true, initial: { type: "back" } },
];

export type ScaffoldPartSpec = {
  key: Exclude<ScaffoldPart, "backgroundColor" | ScreenEventPart>;
  label: string;
  hint: string;
  /** Value used when the part is added. */
  initial: () => unknown;
  fields: ObjectField[];
};

/** Inspector descriptors for the four Scaffold slots. `backgroundColor` is edited as a plain color. */
export const SCAFFOLD_PARTS: ScaffoldPartSpec[] = [
  {
    key: "statusBar",
    label: "Status bar",
    hint: "Icon brightness and (Android) color of the system status bar.",
    initial: () => ({ icons: "auto" }),
    fields: [
      { key: "icons", label: "Icons", control: { kind: "select", options: [{ value: "auto", label: "Automatic" }, { value: "dark", label: "Dark icons (on a light page)" }, { value: "light", label: "Light icons (on a dark page)" }] } },
      { key: "color", label: "Color (Android)", control: color, optional: true, initial: { hex: "#00000000" } },
    ],
  },
  {
    key: "safeArea",
    label: "Safe area",
    hint: "Untick to let the content run under the status bar or the home indicator (SafeArea). An app bar or bottom bar keeps its own.",
    initial: () => ({ top: false, bottom: true }),
    fields: [
      { key: "top", label: "Below the status bar", control: bool },
      { key: "bottom", label: "Above the home indicator", control: bool },
    ],
  },
  {
    key: "appBar",
    label: "App bar",
    hint: "Top bar with a title and action icons (AppBar).",
    initial: () => ({ title: "Title", centerTitle: false, automaticallyImplyLeading: true, actions: [] }),
    fields: [
      { key: "title", label: "Title", control: text },
      { key: "titleStyle", label: "Title style", control: { kind: "object", fields: TEXT_STYLE_FIELDS }, optional: true, initial: { fontSize: 22 } },
      { key: "centerTitle", label: "Center title", control: bool },
      { key: "automaticallyImplyLeading", label: "Back / menu button", control: bool },
      { key: "backgroundColor", label: "Background", control: color, optional: true, initial: { hex: "#FFFFFF" } },
      { key: "foregroundColor", label: "Foreground", control: color, optional: true, initial: { hex: "#1C1B1F" } },
      { key: "elevation", label: "Elevation", control: { kind: "number", min: 0, step: 0.5 }, optional: true, initial: 2 },
      {
        key: "tabs",
        label: "Tabs",
        control: {
          kind: "list",
          itemLabel: "Tab",
          conditionKey: "tabs",
          initialItem: { label: "Tab" },
          item: [
            { key: "label", label: "Label", control: text },
            { key: "icon", label: "Icon", control: icon(), optional: true, initial: "star" },
            { key: "onTap", label: "On tap", control: { kind: "action", allow: "any" }, optional: true, initial: { type: "back" } },
          ],
        },
      },
      { key: "tabsScrollable", label: "Scrollable tabs", control: bool, optional: true, initial: true },
      {
        key: "actions",
        label: "Actions",
        control: {
          kind: "list",
          itemLabel: "Action",
          conditionKey: "actions",
          initialItem: { icon: "search" },
          item: [
            { key: "icon", label: "Icon", control: icon() },
            { key: "color", label: "Icon color", control: color, optional: true, initial: { hex: "#1C1B1F" } },
            { key: "size", label: "Icon size", control: { kind: "number", min: 8, step: 1 }, optional: true, initial: 24 },
            { key: "tooltip", label: "Tooltip", control: text, optional: true, initial: "" },
            { key: "onPressed", label: "On press", control: { kind: "action", allow: "any" }, optional: true, initial: { type: "back" } },
          ],
        },
      },
    ],
  },
  {
    key: "bottomNav",
    label: "Bottom navigation",
    hint: "Material 3 NavigationBar with 2–5 destinations.",
    initial: () => ({
      selectedIndex: 0,
      items: [
        { icon: "home", label: "Home" },
        { icon: "search", label: "Search" },
      ],
    }),
    fields: [
      { key: "selectedIndex", label: "Selected", control: { kind: "number", min: 0, max: 4, integer: true } },
      { key: "backgroundColor", label: "Background", control: color, optional: true, initial: { hex: "#F3EDF7" } },
      {
        key: "items",
        label: "Items",
        control: {
          kind: "list",
          itemLabel: "Item",
          conditionKey: "items",
          initialItem: { icon: "star", label: "Item" },
          item: [NAV_ITEM_FIELDS[0], { key: "selectedIcon", label: "Selected icon", control: icon(), optional: true, initial: "star" }, ...NAV_ITEM_FIELDS.slice(1)],
        },
      },
    ],
  },
  {
    key: "bottomAppBar",
    label: "Bottom app bar",
    hint: "Bar of icon buttons at the bottom (BottomAppBar), with an optional notch for a docked floating button. Replaces the bottom navigation.",
    initial: () => ({ notch: true, items: [{ icon: "menu" }, { icon: "search" }] }),
    fields: [
      { key: "notch", label: "FAB notch", control: bool },
      { key: "backgroundColor", label: "Background", control: color, optional: true, initial: { hex: "#F3EDF7" } },
      {
        key: "items",
        label: "Buttons",
        control: {
          kind: "list",
          itemLabel: "Button",
          conditionKey: "items",
          initialItem: { icon: "star" },
          item: [
            { key: "icon", label: "Icon", control: icon() },
            { key: "iconColor", label: "Icon color", control: color, optional: true, initial: { hex: "#1C1B1F" } },
            { key: "tooltip", label: "Tooltip", control: text, optional: true, initial: "" },
            { key: "onPressed", label: "On press", control: { kind: "action", allow: "any" }, optional: true, initial: { type: "back" } },
          ],
        },
      },
    ],
  },
  {
    key: "customBottomBar",
    label: "Custom bottom bar",
    hint: "Put a custom widget in the Scaffold's bottom slot. Add one in Components → Custom widgets, with the imports and Dart body of a package bar.",
    initial: () => ({ widgetId: "", values: {} }),
    fields: [{ key: "widgetId", label: "Custom widget", control: { kind: "text" } }],
  },
  {
    key: "fab",
    label: "Floating action button",
    hint: "Round action button floating above the content (FloatingActionButton).",
    initial: () => ({ icon: "add", location: "endFloat" }),
    fields: [
      { key: "icon", label: "Icon", control: icon() },
      { key: "iconSize", label: "Icon size", control: { kind: "number", min: 8, step: 1 }, optional: true, initial: 24 },
      { key: "label", label: "Label", control: text, optional: true, initial: "Add" },
      {
        key: "location",
        label: "Location",
        control: {
          kind: "select",
          options: [
            { value: "endFloat", label: "End" },
            { value: "centerFloat", label: "Center" },
            { value: "endDocked", label: "End, docked (needs bottom app bar)" },
            { value: "centerDocked", label: "Center, docked (needs bottom app bar)" },
          ],
        },
      },
      { key: "backgroundColor", label: "Background", control: color, optional: true, initial: { hex: "#EADDFF" } },
      { key: "foregroundColor", label: "Foreground", control: color, optional: true, initial: { hex: "#21005D" } },
      { key: "onPressed", label: "On press", control: { kind: "action", allow: "any" }, optional: true, initial: { type: "back" } },
    ],
  },
  {
    key: "drawer",
    label: "Drawer",
    hint: "Side menu opened from the app bar (Drawer).",
    initial: () => ({ title: "Menu", items: [{ icon: "home", label: "Home" }] }),
    fields: [
      { key: "title", label: "Title", control: text },
      { key: "titleStyle", label: "Title style", control: { kind: "object", fields: TEXT_STYLE_FIELDS }, optional: true, initial: { fontSize: 24 } },
      { key: "items", label: "Items", control: { kind: "list", itemLabel: "Item", conditionKey: "items", initialItem: { icon: "star", label: "Item" }, item: NAV_ITEM_FIELDS } },
    ],
  },
  {
    key: "endDrawer",
    label: "End drawer",
    hint: "Side menu on the right, opened from the app bar (endDrawer).",
    initial: () => ({ title: "Filters", items: [{ icon: "filter_list", label: "Filter" }] }),
    fields: [
      { key: "title", label: "Title", control: text },
      { key: "titleStyle", label: "Title style", control: { kind: "object", fields: TEXT_STYLE_FIELDS }, optional: true, initial: { fontSize: 24 } },
      { key: "items", label: "Items", control: { kind: "list", itemLabel: "Item", conditionKey: "items", initialItem: { icon: "star", label: "Item" }, item: NAV_ITEM_FIELDS } },
    ],
  },
];

/** Token and screen ids a scaffold refers to (colors may be tokens; text styles may use a theme style; actions may navigate to screens). */
export function scaffoldReferences(scaffold: unknown): { colorTokenIds: string[]; textStyleTokenIds: string[]; screenIds: string[] } {
  const out = { colorTokenIds: [] as string[], textStyleTokenIds: [] as string[], screenIds: [] as string[] };
  const walk = (value: unknown, key?: string): void => {
    if (Array.isArray(value)) return value.forEach((v) => walk(v));
    if (typeof value !== "object" || value === null) return;
    const record = value as Record<string, unknown>;
    // In a text style, `tokenId` names a theme text style; everywhere else it is a color token.
    const isTextStyle = key === "titleStyle";
    if (typeof record.tokenId === "string") (isTextStyle ? out.textStyleTokenIds : out.colorTokenIds).push(record.tokenId);
    if (record.type === "navigate" && typeof record.screenId === "string") out.screenIds.push(record.screenId);
    for (const [k, v] of Object.entries(record)) if (!(isTextStyle && k === "tokenId")) walk(v, k);
  };
  const { propRules, ...rest } = (scaffold ?? {}) as { propRules?: Record<string, { value?: unknown }[]> };
  walk(rest);
  // The values of conditional rules: a `titleStyle` value or its `tokenId` names a theme text style; anything else may hold color tokens and navigations.
  for (const [path, rules] of Object.entries(propRules ?? {})) {
    for (const rule of rules) {
      const value = rule.value;
      if (path.endsWith("titleStyle") && typeof value === "object" && value !== null) {
        const id = (value as { tokenId?: unknown }).tokenId;
        if (typeof id === "string") out.textStyleTokenIds.push(id);
        const { tokenId: _ignored, ...others } = value as Record<string, unknown>;
        void _ignored;
        walk(others);
      } else if (path.endsWith("titleStyle.tokenId")) {
        if (typeof value === "string") out.textStyleTokenIds.push(value);
      } else {
        walk(value, path.split(".").pop());
      }
    }
  }
  return out;
}

/**
 * Copy of `value` without any `navigate` action or flow step that targets `screenId` (used when that screen is deleted).
 * A flow left with nothing connected to Start is removed too.
 */
export function withoutNavigationTo<T>(value: T, screenId: string): T {
  const isTarget = (v: unknown) => typeof v === "object" && v !== null && (v as { type?: unknown }).type === "navigate" && (v as { screenId?: unknown }).screenId === screenId;
  const strip = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.filter((x) => !isTarget(x)).map(strip);
    if (typeof v !== "object" || v === null) return v;
    const record = v as Record<string, unknown>;
    // A flow graph: drop the navigate nodes (the chain around them is kept).
    if (record.type === "flow" && Array.isArray(record.nodes) && Array.isArray(record.edges)) return withoutNavigateNodes(record as unknown as FlowAction, screenId);
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(record)) {
      if (isTarget(child)) continue;
      const next = strip(child);
      const emptied = typeof next === "object" && next !== null && (next as { type?: unknown }).type === "flow" && flowIsEmpty(next as FlowAction | never);
      if (!emptied) out[key] = next;
    }
    return out;
  };
  return strip(value) as T;
}
