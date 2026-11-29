import { addScreen, insertNode, renameScreen, type Command, type CommandResult } from "@/core/commands";
import { createWidgetNode, type ProjectDocument } from "@/core/document";

/** Tools exposed to external agents. Kept separate from the transport so it can be unit-tested directly. */
const WIDGET_TYPES = ["Text", "Button", "TextField", "Card", "Switch", "ListView", "Row", "Column"] as const;
type ToolArgs = Record<string, unknown>;
type Runner = (command: Command) => CommandResult;

const isRecord = (value: unknown): value is ToolArgs => typeof value === "object" && value !== null && !Array.isArray(value);
const str = (value: unknown, field: string): string => {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${field} must be a non-empty string`);
  return value;
};

export async function executeStudioTool(name: string, args: ToolArgs, run: Runner, getDoc: () => ProjectDocument): Promise<unknown> {
  const doc = getDoc();
  switch (name) {
    case "studio_status":
      return {
        name: doc.name,
        screens: doc.screens.length,
        variables: doc.state?.variables?.length ?? 0,
        functions: doc.functions?.length ?? 0,
        components: doc.components?.length ?? 0,
      };
    case "list_screens":
      return doc.screens.map((screen) => ({ id: screen.id, name: screen.name, widgets: screen.root.children.length }));
    case "get_project_summary":
      return {
        name: doc.name,
        screens: doc.screens.map((screen) => ({ id: screen.id, name: screen.name, widgets: screen.root.children.length })),
        variables: (doc.state?.variables ?? []).map((v) => ({ id: v.id, name: v.name, type: v.type })),
        functions: (doc.functions ?? []).map((f) => f.name),
        components: doc.components.map((c) => c.name),
        connections: (doc.connections ?? []).map((c) => c.name),
      };
    case "add_screen": {
      const result = run((d) => addScreen(d, { name: str(args.name, "name") }));
      if (!result.ok) throw new Error(result.error.message);
      const created = getDoc().screens.at(-1);
      return { id: created?.id, name: created?.name };
    }
    case "add_widget": {
      const screenId = str(args.screenId, "screenId");
      const screen = doc.screens.find((s) => s.id === screenId);
      if (!screen) throw new Error(`Screen ${screenId} not found`);
      const requested = str(args.type, "type");
      if (!(WIDGET_TYPES as readonly string[]).includes(requested)) throw new Error(`Unsupported widget type: ${requested}`);
      const type = requested as (typeof WIDGET_TYPES)[number];
      const node = createWidgetNode(type);
      if (isRecord(args.props)) Object.assign((node as { props: ToolArgs }).props, args.props);
      const wanted = typeof args.parentId === "string" && args.parentId ? args.parentId : screen.root.id;
      const parentId = doc.screens.find((s) => s.id === wanted)?.root.id ?? wanted;
      const result = run((d) => insertNode(d, { parentId, node }));
      if (!result.ok) throw new Error(result.error.message);
      return { id: node.id, type };
    }
    case "rename_screen": {
      const result = run((d) => renameScreen(d, str(args.screenId, "screenId"), str(args.name, "name")));
      if (!result.ok) throw new Error(result.error.message);
      return { ok: true };
    }
    case "export_project":
      return doc;
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
