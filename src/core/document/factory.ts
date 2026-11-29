import { createId } from "./ids";
import { getWidgetDefinition } from "./registry";
import { buildGSpend } from "./gspend";
import { applyFullTemplate, hasFullTemplate } from "./starter-templates";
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
export const STARTER_KINDS = ["blank", "auth", "dashboard", "commerce", "gspend", "todo", "chat", "notes", "fitness", "recipes"] as const;
export type StarterKind = (typeof STARTER_KINDS)[number];
export const STARTER_LABELS: Record<StarterKind, string> = { blank: "Blank", auth: "Login screen", dashboard: "Dashboard", commerce: "Product grid", gspend: "G-Spend · expense tracker", todo: "Tasks & checklist", chat: "Chat app", notes: "Notes app", fitness: "Workout tracker", recipes: "Recipe browser" };

/** What the studio creates for "New project": a themed project with an optional starting layout. */
export function createStarterProject(name: string, kind: StarterKind = "blank"): ProjectDocument {
  const base = createProject(name);
  const doc: ProjectDocument = { ...base, theme: { ...base.theme, app: { seedColor: DEFAULT_SEED_COLOR, themeMode: "system", useMaterial3: true } } };
  const root = doc.screens[0].root;
  const add = (type: Parameters<typeof createWidgetNode>[0], props: Record<string, unknown> = {}, children: WidgetNode[] = []): WidgetNode => {
    const node = createWidgetNode(type);
    return { ...node, props: { ...(node as { props: object }).props, ...props }, children } as WidgetNode;
  };
  if (hasFullTemplate(kind)) return applyFullTemplate(doc, kind);
  if (kind === "auth") {
    const email = add("TextField", { labelText: "Email", hintText: "you@example.com" });
    const password = add("TextField", { labelText: "Password", obscureText: true });
    const button = add("Button", { label: "Sign in", onPressed: { type: "flow", steps: [{ type: "snackbar", message: "Sign in" }] } });
    root.children = [email, password, button];
  } else if (kind === "dashboard") {
    const title = add("Text", { text: "Dashboard", style: { fontSize: 24, fontWeight: 700 } } as never);
    root.children = [title, add("Card", {}, [add("Text", { text: "Welcome back" })])];
  } else if (kind === "gspend") {
    return buildGSpend(doc);  } else if (kind === "commerce") {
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
