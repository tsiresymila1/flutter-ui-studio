import { insertNode, type CommandResult } from "@/core/commands";
import { createWidgetNode, type WidgetType } from "@/core/document";
import { resolveInsertion } from "@/features/widget-library/insertion";
import { useEditorStore } from "./store";

/** Adds a widget relative to `targetNodeId` (default: current selection), selecting it on success. */
export function addWidget(type: WidgetType, targetNodeId?: string | null, ascend = true): CommandResult | null {
  const store = useEditorStore.getState();
  const target = targetNodeId === undefined ? store.selectedNodeId : targetNodeId;
  const spot = resolveInsertion(store.history.present, store.activeScreenId, type, target, ascend);
  if (!spot.ok) {
    store.notify("error", spot.reason);
    return null;
  }
  const node = createWidgetNode(type);
  return store.run((doc) => insertNode(doc, { parentId: spot.parentId, node, index: spot.index }));
}
