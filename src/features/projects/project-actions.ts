import { createProject, type ProjectDocument } from "@/core/document";
import { prepareImport, type ProjectMeta } from "@/core/persistence";
import { useEditorStore } from "@/features/editor/store";
import { saveNow } from "./autosave";
import { getStorage } from "./storage";

const LAST_PROJECT_KEY = "flutter-ui-studio:last-project";

const remember = (id: string) => {
  try {
    localStorage.setItem(LAST_PROJECT_KEY, id);
  } catch {
    /* non-fatal: private mode */
  }
};
const lastId = (): string | null => {
  try {
    return localStorage.getItem(LAST_PROJECT_KEY);
  } catch {
    return null;
  }
};

const message = (error: unknown) => (error instanceof Error ? error.message : "Unknown error");

/** Opens the last project, any loadable project, or creates a fresh one. Corrupted records are skipped, never deleted. */
export async function bootstrapEditor(): Promise<void> {
  const store = useEditorStore.getState();
  try {
    const storage = getStorage();
    const metas = await storage.list();
    const ordered = [...metas].sort((a, b) => (a.id === lastId() ? -1 : b.id === lastId() ? 1 : 0));
    for (const meta of ordered) {
      const loaded = await storage.load(meta.id);
      if (loaded?.ok) {
        store.loadProject(loaded.doc);
        remember(loaded.doc.id);
        return;
      }
      store.notify("error", `Project “${meta.name}” could not be opened (${loaded && !loaded.ok ? loaded.errors[0]?.message : "missing"}). It was left untouched.`);
    }
    await createNewProject();
  } catch (error) {
    // Storage unavailable (e.g. blocked): keep working in memory and say so.
    store.loadProject(createProject("Untitled project"));
    store.setSaveStatus("error", message(error));
  }
}

export async function listProjects(): Promise<ProjectMeta[]> {
  return getStorage().list();
}

export async function createNewProject(name = "Untitled project"): Promise<void> {
  await saveNow();
  const storage = getStorage();
  const existing = await storage.list();
  const doc = prepareImport(createProject(name), existing);
  await storage.save(doc);
  useEditorStore.getState().loadProject(doc);
  remember(doc.id);
}

export async function openProjectById(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await saveNow();
  const loaded = await getStorage().load(id);
  if (!loaded) return { ok: false, error: "Project not found" };
  if (!loaded.ok) return { ok: false, error: `Project is damaged: ${loaded.errors[0]?.path || "document"}: ${loaded.errors[0]?.message}` };
  useEditorStore.getState().loadProject(loaded.doc);
  remember(id);
  return { ok: true };
}

export async function deleteProjectById(id: string): Promise<void> {
  const current = useEditorStore.getState().history.present.id;
  await getStorage().delete(id);
  if (id !== current) return;
  const rest = await getStorage().list();
  for (const meta of rest) {
    if ((await openProjectById(meta.id)).ok) return;
  }
  await createNewProject();
}

/** Imports an already-validated document as a *new* project and opens it. */
export async function importProjectDocument(doc: ProjectDocument): Promise<ProjectDocument> {
  await saveNow();
  const storage = getStorage();
  const prepared = prepareImport(doc, await storage.list());
  await storage.save(prepared);
  useEditorStore.getState().loadProject(prepared);
  remember(prepared.id);
  return prepared;
}
