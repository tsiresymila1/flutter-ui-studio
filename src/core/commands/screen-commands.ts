import { produce } from "immer";
import {
  createRootNode,
  createScreen,
  createId,
  regenerateIds,
  type ProjectDocument,
} from "@/core/document";
import { fail, succeed, type CommandResult } from "./result";

export function addScreen(doc: ProjectDocument, args: { name?: string; width?: number; height?: number } = {}): CommandResult {
  const base = doc.screens[doc.screens.length - 1];
  const screen = createScreen(args.name ?? `Screen ${doc.screens.length + 1}`, args.width ?? base?.width, args.height ?? base?.height);
  const next = produce(doc, (d) => void d.screens.push(screen));
  return succeed(next, { label: "Add screen", activeScreenId: screen.id, selectNodeId: null });
}

export function renameScreen(doc: ProjectDocument, screenId: string, name: string): CommandResult {
  if (!doc.screens.some((s) => s.id === screenId)) return fail("not-found", `Screen ${screenId} not found`);
  const trimmed = name.trim();
  if (trimmed === "") return fail("invalid-props", "Screen name cannot be empty");
  const next = produce(doc, (d) => {
    const s = d.screens.find((x) => x.id === screenId);
    if (s) s.name = trimmed;
  });
  return succeed(next, { label: "Rename screen", coalesceKey: `screen-name:${screenId}` });
}

export function deleteScreen(doc: ProjectDocument, screenId: string): CommandResult {
  const index = doc.screens.findIndex((s) => s.id === screenId);
  if (index < 0) return fail("not-found", `Screen ${screenId} not found`);
  if (doc.screens.length === 1) return fail("last-screen", "A project needs at least one screen");
  const fallback = doc.screens[index === 0 ? 1 : index - 1].id;
  const next = produce(doc, (d) => void d.screens.splice(index, 1));
  return succeed(next, { label: "Delete screen", activeScreenId: fallback, selectNodeId: null });
}

export function duplicateScreen(doc: ProjectDocument, screenId: string): CommandResult {
  const index = doc.screens.findIndex((s) => s.id === screenId);
  if (index < 0) return fail("not-found", `Screen ${screenId} not found`);
  const src = doc.screens[index];
  const copy = { ...structuredClone(src), id: createId("screen"), name: `${src.name} copy`, root: regenerateIds(src.root) };
  const next = produce(doc, (d) => void d.screens.splice(index + 1, 0, copy));
  return succeed(next, { label: "Duplicate screen", activeScreenId: copy.id, selectNodeId: null });
}

export function setScreenSize(doc: ProjectDocument, screenId: string, width: number, height: number): CommandResult {
  if (!doc.screens.some((s) => s.id === screenId)) return fail("not-found", `Screen ${screenId} not found`);
  if (!(width > 0) || !(height > 0)) return fail("invalid-props", "Screen size must be positive");
  const next = produce(doc, (d) => {
    const s = d.screens.find((x) => x.id === screenId);
    if (s) {
      s.width = width;
      s.height = height;
    }
  });
  return succeed(next, { label: "Change device size" });
}

/** The defined way to clear a root: replaces it with a fresh default root. */
export function resetScreen(doc: ProjectDocument, screenId: string): CommandResult {
  if (!doc.screens.some((s) => s.id === screenId)) return fail("not-found", `Screen ${screenId} not found`);
  const root = createRootNode();
  const next = produce(doc, (d) => {
    const s = d.screens.find((x) => x.id === screenId);
    if (s) s.root = root;
  });
  return succeed(next, { label: "Reset screen", selectNodeId: root.id });
}

export function renameProject(doc: ProjectDocument, name: string): CommandResult {
  const trimmed = name.trim();
  if (trimmed === "") return fail("invalid-props", "Project name cannot be empty");
  return succeed(produce(doc, (d) => void (d.name = trimmed)), { label: "Rename project", coalesceKey: "project-name" });
}
