import { createId } from "./ids";
import { getWidgetDefinition } from "./registry";
import { singleNodeFlow, stepsToFlow } from "./flow-model";
import type { WidgetType } from "./props";
import {
  CURRENT_SCHEMA_VERSION,
  type NodeOfType,
  type ProjectDocument,
  type ScreenDocument,
  type WidgetNode,
} from "./types";

/** New node with fresh ID and fresh default props. */
export function createWidgetNode<T extends WidgetType>(type: T): NodeOfType<T> {
  const def = getWidgetDefinition(type);
  return { id: createId("node"), type, props: def.defaultProps(), children: [] } as unknown as NodeOfType<T>;
}

export function createRootNode(): WidgetNode {
  const root = createWidgetNode("Column");
  root.props.crossAxisAlignment = "stretch";
  return root;
}

export function createScreen(name: string, width = 393, height = 852): ScreenDocument {
  return { id: createId("screen"), name, width, height, root: createRootNode() };
}

/** Flutter's own blue (`Colors.blue`), the seed of the theme a new project starts with. */
export const DEFAULT_SEED_COLOR = "#2196F3";

/** Starters offered when creating a project. */
export const STARTER_KINDS = ["blank", "auth", "dashboard", "commerce", "gspend"] as const;
export type StarterKind = (typeof STARTER_KINDS)[number];
export const STARTER_LABELS: Record<StarterKind, string> = { blank: "Blank", auth: "Login screen", dashboard: "Dashboard", commerce: "Product grid", gspend: "G-Spend · expense tracker" };

/** What the studio creates for "New project": a themed project with an optional starting layout. */
export function createStarterProject(name: string, kind: StarterKind = "blank"): ProjectDocument {
  const base = createProject(name);
  let doc: ProjectDocument = { ...base, theme: { ...base.theme, app: { seedColor: DEFAULT_SEED_COLOR, themeMode: "system", useMaterial3: true } } };
  const root = doc.screens[0].root;
  const add = (type: Parameters<typeof createWidgetNode>[0], props: Record<string, unknown> = {}, children: WidgetNode[] = []): WidgetNode => {
    const node = createWidgetNode(type);
    return { ...node, props: { ...(node as { props: object }).props, ...props }, children } as WidgetNode;
  };
  if (kind === "auth") {
    const email = add("TextField", { labelText: "Email", hintText: "you@example.com" });
    const password = add("TextField", { labelText: "Password", obscureText: true });
    const button = add("Button", { label: "Sign in", onPressed: { type: "flow", steps: [{ type: "snackbar", message: "Sign in" }] } });
    root.children = [email, password, button];
  } else if (kind === "dashboard") {
    const title = add("Text", { text: "Dashboard", style: { fontSize: 24, fontWeight: 700 } } as never);
    root.children = [title, add("Card", {}, [add("Text", { text: "Welcome back" })])];
  } else if (kind === "gspend") {
    // A full expense tracker: chart, async state, API mock, state bindings, two screens and navigation.
    // A pure-Flutter bar chart: no external package, so the browser preview compiles out of the box.
    const chartDef = {
      id: createId("customWidget"),
      name: "SpendChart",
      props: [
        { key: "title", label: "Title", type: "string" as const, default: "Spending" },
        { key: "values", label: "Values", type: "string" as const, default: "12,25,18" },
        { key: "height", label: "Height", type: "double" as const, default: 180 },
      ],
      doc: "A small bar chart drawn with plain Flutter widgets (works in the browser preview).",
      body: "final bars = values.split(',').map((s) => double.tryParse(s.trim()) ?? 0).toList();\nfinal biggest = bars.fold<double>(0, (a, b) => a > b ? a : b);\nreturn Column(\n  crossAxisAlignment: CrossAxisAlignment.start,\n  children: [\n    Text(title),\n    SizedBox(\n      height: height,\n      child: Row(\n        crossAxisAlignment: CrossAxisAlignment.end,\n        children: [\n          for (final value in bars)\n            Expanded(\n              child: Container(\n                margin: const EdgeInsets.symmetric(horizontal: 2),\n                height: biggest == 0 ? 0 : (value / biggest) * height,\n                decoration: BoxDecoration(color: Colors.blue, borderRadius: BorderRadius.circular(4)),\n              ),\n            ),\n        ],\n      ),\n    ),\n  ],\n);\n",
    };
    const cid = createId("connection");
    const eid = createId("endpoint");
    doc = {
      ...doc,
      customWidgets: [chartDef],
      connections: [{
        id: cid, name: "expenses", baseUrl: "https://api.example.com", headers: [],
        endpoints: [{ id: eid, name: "listExpenses", method: "GET", path: "/expenses", inputs: [], mockBody: "{\"items\":[{\"amount\":12},{\"amount\":25},{\"amount\":18}]}" }],
      }],
      state: { variables: [
        { id: createId("variable"), name: "total", type: "double", initial: 0, scope: { type: "app" } },
        { id: createId("variable"), name: "history", type: "json", initial: "[]", scope: { type: "app" } },
        { id: createId("variable"), name: "note", type: "string", initial: "", scope: { type: "app" } },
      ] },
    };
    const [total, history, note] = doc.state!.variables.map((v) => v.id);
    const chart = { ...createWidgetNode("CustomWidget"), props: { widgetId: chartDef.id, values: { title: "Spending", values: "12,25,18" } } } as WidgetNode;
    const summary = add("Text", { text: "G-Spend · track every expense" });
    const totalText = add("Text", { text: "Total: 0.0" });
    const openButton = add("Button", { label: "Add expense", onPressed: { type: "navigate", screenId: "", mode: "push" } } as never);
    doc.screens[0].name = "Home";
    doc.screens[0].root.children = [summary, chart, totalText, openButton];
    doc.screens[0].scaffold = { onLoad: stepsToFlow([
      { type: "setAsync", op: "start", statusVariableId: note, dataVariableId: history },
      { type: "endpoint", connectionId: cid, endpointId: eid, args: {}, result: [{ variableId: history, path: "items" }] },
      { type: "setAsync", op: "success", statusVariableId: note, dataVariableId: history, data: { type: "value", value: "[]" } },
    ]) };
    const addScreen = { ...doc.screens[0], id: createId("screen"), name: "Add expense" };
    addScreen.root = { ...createRootNode(), children: [] };
    addScreen.scaffold = undefined;
    const field = add("TextField", { labelText: "Expense note", valueVariable: note });
    const save = add("Button", { label: "Save expense", onPressed: singleNodeFlow({ type: "update", variableId: total, op: "set", value: { type: "value", value: 25 } }) });
    addScreen.root.children = [field, save];
    doc.screens.push(addScreen);
    // Now that the second screen exists, point the navigation action at it.
    (openButton as { props: { onPressed: { screenId: string } } }).props.onPressed.screenId = addScreen.id;
    void total;
  } else if (kind === "commerce") {
    const title = add("Text", { text: "Products", style: { fontSize: 24, fontWeight: 700 } } as never);
    root.children = [title, add("GridView", { crossAxisCount: 2 }, [add("Card", {}, [add("Text", { text: "Product" })])])];
  }
  return doc;
}

export function createProject(name: string, now: string = new Date().toISOString()): ProjectDocument {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: createId("project"),
    name,
    createdAt: now,
    updatedAt: now,
    theme: { colors: [], textStyles: [] },
    screens: [createScreen("Home")],
    assets: [],
    components: [],
  };
}
