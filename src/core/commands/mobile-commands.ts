import { produce } from "immer";
import type { MobileConfig, ProjectDocument } from "@/core/document/types";
import { succeed, type CommandResult } from "./result";

/** Replaces the project's mobile app config (identity, permissions, native files). */
export function setMobile(doc: ProjectDocument, mobile: MobileConfig | null): CommandResult {
  const next = produce(doc, (d) => {
    d.mobile = mobile ?? undefined;
  });
  return succeed(next, { label: "Update mobile app" });
}

/** Adds or replaces one hand-written native file (e.g. android/app/build.gradle). */
export function setNativeFile(doc: ProjectDocument, path: string, content: string): CommandResult {
  const next = produce(doc, (d) => {
    const files = d.mobile?.nativeFiles ?? [];
    const existing = files.findIndex((f) => f.path === path);
    const file = { path, content };
    if (existing >= 0) files[existing] = file;
    else files.push(file);
    d.mobile = { ...(d.mobile ?? {}), nativeFiles: files };
  });
  return succeed(next, { label: `Native file ${path}` });
}

/** Removes one hand-written native file. */
export function removeNativeFile(doc: ProjectDocument, path: string): CommandResult {
  const next = produce(doc, (d) => {
    const files = (d.mobile?.nativeFiles ?? []).filter((f) => f.path !== path);
    d.mobile = { ...(d.mobile ?? {}), nativeFiles: files };
  });
  return succeed(next, { label: `Remove ${path}` });
}
