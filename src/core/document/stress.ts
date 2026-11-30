import { createStarterProject, createWidgetNode } from "./factory";
import type { ProjectDocument } from "./types";

/** Deterministic large document used by performance tests and manual profiling. */
export function createStressProject(nodeCount = 500): ProjectDocument {
  const doc = createStarterProject("Stress test", "blank");
  doc.screens[0].root.children = Array.from({ length: nodeCount }, (_, index) => {
    const node = createWidgetNode("Text");
    node.props.text = `Item ${index}`;
    return node;
  });
  return doc;
}
