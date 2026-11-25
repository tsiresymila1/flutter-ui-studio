import { deleteNode, duplicateNode, moveNode, moveNodeBy } from "@/core/commands";
import { locateNodeInProject } from "@/core/document";
import type { ShortcutAction } from "./shortcuts";
import { useEditorStore } from "./store";

/** Executes a routed shortcut against the store. All document changes go through commands. */
export function performAction(action: ShortcutAction): void {
  const s = useEditorStore.getState();
  const id = s.selectedNodeId;
  const doc = s.history.present;

  switch (action) {
    case "undo":
      return s.undo();
    case "redo":
      return s.redo();
    case "help":
      return s.setShortcutsOpen(true);
    case "deselect":
      return s.select(null);
    case "zoomIn":
      return s.setZoom(s.zoom * 1.25);
    case "zoomOut":
      return s.setZoom(s.zoom / 1.25);
    case "zoomReset":
      return s.setZoom(1);
    case "zoomFit":
      return s.requestFit();
  }
  if (!id) return;
  const loc = locateNodeInProject(doc, id);
  if (!loc) return;

  switch (action) {
    case "delete":
      s.run((d) => deleteNode(d, id));
      return;
    case "duplicate":
      s.run((d) => duplicateNode(d, id));
      return;
    case "moveUp":
      s.run((d) => moveNodeBy(d, id, -1));
      return;
    case "moveDown":
      s.run((d) => moveNodeBy(d, id, 1));
      return;
    case "selectParent":
      if (loc.parent) s.select(loc.parent.id);
      return;
    case "outdent": {
      const parentLoc = loc.parent ? locateNodeInProject(doc, loc.parent.id) : null;
      if (!parentLoc?.parent) return s.notify("error", "Already at the top level");
      const grand = parentLoc.parent.id;
      const at = parentLoc.index + 1;
      s.run((d) => moveNode(d, { nodeId: id, newParentId: grand, index: at }));
      return;
    }
    case "indent": {
      const prev = loc.parent?.children[loc.index - 1];
      if (!prev) return s.notify("error", "No previous sibling to move into");
      s.run((d) => moveNode(d, { nodeId: id, newParentId: prev.id, index: prev.children.length }));
      return;
    }
  }
}
