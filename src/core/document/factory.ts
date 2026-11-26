import { createId } from "./ids";
import { getWidgetDefinition } from "./registry";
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

/** What the studio creates for "New project": the plain project plus a blue Material 3 theme (light/dark, follows the system). */
export function createStarterProject(name: string): ProjectDocument {
  const doc = createProject(name);
  return { ...doc, theme: { ...doc.theme, app: { seedColor: DEFAULT_SEED_COLOR, themeMode: "system", useMaterial3: true } } };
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
