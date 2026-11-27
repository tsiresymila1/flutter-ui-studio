import { z } from "zod";
import type { ProjectDocument } from "./types";

/** A pub.dev package the project depends on, with a pubspec version constraint (`^1.2.0`, `any`, `>=1.0.0 <2.0.0`). */
export type DependencyDefinition = { name: string; version: string };

export const DEPENDENCY_LIMIT = 50;

/** Packages the generated project already declares itself: they cannot be re-declared here. */
export const MANAGED_PACKAGES: readonly string[] = ["flutter", "flutter_test", "flutter_lints", "flutter_riverpod", "go_router"];

const PACKAGE_NAME = /^[a-z][a-z0-9_]*$/;
// `any`, `1.2.3`, `^1.2.3`, `>=1.0.0 <2.0.0`, `>1.0.0`, with an optional pre-release / build suffix on each version.
const VERSION = "\\d+\\.\\d+\\.\\d+(?:[-+][0-9A-Za-z.\\-+]+)?";
const CONSTRAINT = new RegExp(`^(?:any|\\^${VERSION}|${VERSION}|[<>]=?\\s*${VERSION}(?:\\s+[<>]=?\\s*${VERSION})?)$`);

/** Why `name` cannot be a package name, or `null`. */
export function dependencyNameError(name: string): string | null {
  if (!PACKAGE_NAME.test(name)) return `"${name}" is not a package name (lowercase letters, digits and underscores, starting with a letter)`;
  if (MANAGED_PACKAGES.includes(name)) return `"${name}" is already declared by the generated project`;
  return null;
}

/** Why `version` cannot be a pubspec version constraint, or `null`. */
export function dependencyVersionError(version: string): string | null {
  return CONSTRAINT.test(version.trim()) ? null : `"${version}" is not a version constraint (e.g. ^1.2.0, any, >=1.0.0 <2.0.0)`;
}

const nameSchema = z.string().superRefine((name, ctx) => {
  const error = dependencyNameError(name);
  if (error) ctx.addIssue({ code: "custom", message: error });
});
const versionSchema = z.string().superRefine((version, ctx) => {
  const error = dependencyVersionError(version);
  if (error) ctx.addIssue({ code: "custom", message: error });
});

export const dependencySchema = z.strictObject({ name: nameSchema, version: versionSchema });
export const dependenciesSchema = z.array(dependencySchema).max(DEPENDENCY_LIMIT);

export const dependenciesOf = (doc: ProjectDocument): DependencyDefinition[] => doc.dependencies ?? [];
