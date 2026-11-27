import { createCustomWidgetNode, createInstanceNode, insertNode, type Command, type CommandResult } from "@/core/commands";
import { dropCommand, type DragSubject } from "@/features/widget-library/drop";
import { createWidgetNode, getCustomWidget, type WidgetType } from "@/core/document";
import { resolveInsertion } from "@/features/widget-library/insertion";
import { activeRootNodeId, useEditorStore } from "./store";

/** Adds a widget relative to `targetNodeId` (default: current selection), selecting it on success. */
export function addWidget(type: WidgetType, targetNodeId?: string | null, ascend = true): CommandResult | null {
  return addNode(type, () => createWidgetNode(type), targetNodeId, ascend);
}

/** Adds an Image widget that shows the given imported asset. */
export function addImage(assetId: string, targetNodeId?: string | null): CommandResult | null {
  return addNode("Image", () => {
    const node = createWidgetNode("Image");
    node.props.asset = assetId;
    return node;
  }, targetNodeId, true);
}

/** Inserts an instance of a component with the same placement rules as widgets. */
export function addInstance(componentId: string, targetNodeId?: string | null): CommandResult | null {
  return addNode("ComponentInstance", () => createInstanceNode(componentId), targetNodeId, true);
}

/** Inserts an instance of a custom widget with the same placement rules as widgets. */
export function addCustomWidgetInstance(widgetId: string, targetNodeId?: string | null): CommandResult | null {
  const def = getCustomWidget(useEditorStore.getState().history.present, widgetId);
  return def ? addNode("CustomWidget", () => createCustomWidgetNode(def), targetNodeId, true) : null;
}

function addNode(
  type: WidgetType,
  create: () => ReturnType<typeof createWidgetNode>,
  targetNodeId: string | null | undefined,
  ascend: boolean,
): CommandResult | null {
  const store = useEditorStore.getState();
  const target = targetNodeId === undefined ? store.selectedNodeId : targetNodeId;
  const spot = resolveInsertion(store.history.present, activeRootNodeId(store), type, target, ascend);
  if (!spot.ok) {
    store.notify("error", spot.reason);
    return null;
  }
  const node = create();
  return store.run((doc) => insertNode(doc, { parentId: spot.parentId, node, index: spot.index }));
}

/**
 * Runs a command and returns its error message instead of toasting it, so inline controls can show the
 * problem next to the field. Returns `null` when the command was applied.
 */
export function runInline(command: Command): string | null {
  const store = useEditorStore.getState();
  const result = command(store.history.present);
  if (!result.ok) return result.error.message;
  store.run(() => result);
  return null;
}

/** Performs a resolved drop (new widget, new instance, or move) through the undoable command pipeline. */
export function commitDrop(subject: DragSubject, parentId: string, index: number): CommandResult {
  return useEditorStore.getState().run(dropCommand(subject, parentId, index));
}
