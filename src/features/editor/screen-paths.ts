import { toSnakeCase } from "@/core/codegen/serializers";
import type { ProjectDocument } from "@/core/document";

/**
 * The go_router path of every screen, for display: the explicit route, `/` for the first screen, otherwise `/<name in snake_case>`.
 * Mirrors the exporter (`explicit` tells apart a path the user typed from a derived one); the export stays the source of truth.
 */
export function screenPaths(doc: ProjectDocument): Map<string, { path: string; explicit: boolean }> {
  const out = new Map<string, { path: string; explicit: boolean }>();
  const taken = new Set<string>(doc.screens.flatMap((s) => (s.route ? [s.route] : [])));
  if (!doc.screens[0]?.route) taken.add("/");
  doc.screens.forEach((screen, i) => {
    if (screen.route) return void out.set(screen.id, { path: screen.route, explicit: true });
    if (i === 0) return void out.set(screen.id, { path: "/", explicit: false });
    const slug = toSnakeCase(screen.name).replace(/_screen$/, "") || `screen${i + 1}`;
    let path = `/${slug}`;
    for (let n = 2; taken.has(path); n += 1) path = `/${slug}${n}`;
    taken.add(path);
    out.set(screen.id, { path, explicit: false });
  });
  return out;
}
