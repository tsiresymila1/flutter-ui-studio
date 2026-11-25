import { setNodeProp } from "@/core/commands";
import { useEditorStore } from "@/features/editor/store";

/**
 * Validates and commits one property edit. Returns an error message (document untouched) or `null` on success.
 * Errors are returned instead of toasted so controls can show them inline next to the field.
 */
export function commitProp(nodeId: string, path: string, value: unknown): string | null {
  const store = useEditorStore.getState();
  const result = setNodeProp(store.history.present, nodeId, path, value);
  if (!result.ok) return result.error.message;
  store.run(() => result);
  return null;
}
