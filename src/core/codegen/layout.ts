import type { StateVariable } from "@/core/document";
import { toSnakeCase, uniqueName } from "./serializers";

/** Where each generated file lives: per-feature clean architecture (`presentation/` + `application/`), `core/` and `shared/`. */
export const TOKENS_PATH = "lib/core/theme/app_tokens.dart";
export const THEME_PATH = "lib/core/theme/app_theme.dart";
export const ROUTER_PATH = "lib/core/router/app_router.dart";
export const APP_PATH = "lib/app.dart";
export const SHARED_STATE_PATH = "lib/shared/state/app_state.dart";
export const SHARED_ACTIONS_PATH = "lib/shared/actions/shared_actions.dart";

/** Feature directory names (`home` for `HomeScreen`), unique per screen. */
export function featureNames(screens: ReadonlyMap<string, string>): Map<string, string> {
  const taken = new Set<string>();
  const out = new Map<string, string>();
  for (const [screenId, className] of screens) {
    const base = toSnakeCase(className).replace(/_screen$/, "") || "screen";
    out.set(screenId, uniqueName(base, taken));
  }
  return out;
}

export const screenPath = (feature: string, className: string): string => `lib/features/${feature}/presentation/${toSnakeCase(className)}.dart`;
export const componentPath = (className: string): string => `lib/shared/widgets/${toSnakeCase(className)}.dart`;
/** `lib/shared/widgets/custom/<name>.dart`: one custom widget (written in the studio). */
export const customWidgetPath = (className: string): string => `lib/shared/widgets/custom/${toSnakeCase(className)}.dart`;
export const featureStatePath = (feature: string): string => `lib/features/${feature}/application/${feature}_state.dart`;
export const featureActionsPath = (feature: string): string => `lib/features/${feature}/application/${feature}_actions.dart`;

/** `lib/shared/state/<component>_state.dart`: the state of one component (a copy per instance). */
export const componentStatePath = (className: string): string => `lib/shared/state/${toSnakeCase(className)}_state.dart`;

/** The state file that declares `variable`'s provider (`componentStates`: component id → its state file). */
export function stateFileOf(variable: StateVariable, features: ReadonlyMap<string, string>, componentStates: ReadonlyMap<string, string> = new Map()): string {
  const scope = variable.scope;
  if (scope.type === "app") return SHARED_STATE_PATH;
  if (scope.type === "component") return componentStates.get(scope.componentId) ?? SHARED_STATE_PATH;
  const feature = features.get(scope.screenId);
  return feature ? featureStatePath(feature) : SHARED_STATE_PATH;
}

/** Relative import path from one `lib/…` file to another (`../../shared/x.dart`, `core/router/r.dart`). */
export function relativeImport(from: string, to: string): string {
  const fromDir = from.split("/").slice(0, -1);
  const toParts = to.split("/");
  let common = 0;
  while (common < fromDir.length && common < toParts.length - 1 && fromDir[common] === toParts[common]) common += 1;
  return [...Array(fromDir.length - common).fill(".."), ...toParts.slice(common)].join("/");
}
