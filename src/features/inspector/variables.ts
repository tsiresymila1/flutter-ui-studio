import { useMemo } from "react";
import { locateNodeInProject, variablesOf, type StateVariable } from "@/core/document";
import { selectDoc, useEditorStore } from "@/features/editor/store";

/** The variables the current selection (or active screen/component) may use: app-scope ones and its own screen's. */
export function useVisibleVariables(): StateVariable[] {
  const doc = useEditorStore(selectDoc);
  const selectedId = useEditorStore((s) => s.selectedNodeId);
  const activeScreenId = useEditorStore((s) => s.activeScreenId);
  const activeComponentId = useEditorStore((s) => s.activeComponentId);
  return useMemo(() => {
    const owner = selectedId ? locateNodeInProject(doc, selectedId)?.owner : undefined;
    const inComponent = owner ? owner.kind === "component" : activeComponentId !== null;
    const screenId = owner?.kind === "screen" ? owner.id : activeScreenId;
    return variablesOf(doc).filter((v) => v.scope.type === "app" || (!inComponent && v.scope.screenId === screenId));
  }, [doc, selectedId, activeScreenId, activeComponentId]);
}

/** The type of the selected node, used to filter bindable variables. */
export function useSelectedNodeType(): string | null {
  const doc = useEditorStore(selectDoc);
  const selectedId = useEditorStore((s) => s.selectedNodeId);
  return useMemo(() => (selectedId ? (locateNodeInProject(doc, selectedId)?.node.type ?? null) : null), [doc, selectedId]);
}
