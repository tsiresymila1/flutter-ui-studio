import { variableDartType, variablesOf, type ProjectDocument, type StateVariable, type StateVariableValue } from "@/core/document";
import { printExpr } from "./dart-ast";
import { SHARED_STATE_PATH, featureStatePath, stateFileOf } from "./layout";
import { dartString, toPascalCase } from "./serializers";

export const RIVERPOD_IMPORT = "package:flutter_riverpod/flutter_riverpod.dart";

export const providerName = (v: StateVariable): string => `${v.name}Provider`;
export const notifierName = (v: StateVariable): string => `${toPascalCase(v.name)}Notifier`;

/** A variable value as Dart source (`'text'`, `3`, `0.5`, `true`). Doubles always print a decimal point. */
export function stateLiteral(type: StateVariable["type"], value: StateVariableValue): string {
  if (type === "string") return printExpr(dartString(String(value)), 0, 0);
  if (type === "bool") return value === true ? "true" : "false";
  if (type === "double") return Number.isInteger(value) ? `${value}.0` : String(value);
  return String(value);
}

function stateFile(path: string, variables: readonly StateVariable[]): { path: string; content: string } {
  const lines = [`import '${RIVERPOD_IMPORT}';`, ""];
  for (const v of variables) {
    const type = variableDartType(v.type);
    const screen = v.scope.type === "screen";
    lines.push(
      `${screen ? "/// Resets when its screen leaves the tree.\n" : ""}class ${notifierName(v)} extends Notifier<${type}> {`,
      "  @override",
      `  ${type} build() => ${stateLiteral(v.type, v.initial)};`,
      "",
      `  void set(${type} value) => state = value;`,
      "}",
      "",
      `final ${providerName(v)} = NotifierProvider${screen ? ".autoDispose" : ""}<${notifierName(v)}, ${type}>(${notifierName(v)}.new);`,
      "",
    );
  }
  return { path, content: lines.join("\n") };
}

/**
 * One file per scope: app-scope variables in `lib/shared/state/app_state.dart`, each screen's own in its feature's
 * `application/<feature>_state.dart`. Files exist only when they declare something.
 */
export function generateStateFiles(doc: ProjectDocument, features: ReadonlyMap<string, string>): { path: string; content: string }[] {
  const byFile = new Map<string, StateVariable[]>();
  for (const v of variablesOf(doc)) byFile.set(stateFileOf(v, features), [...(byFile.get(stateFileOf(v, features)) ?? []), v]);
  const order = [SHARED_STATE_PATH, ...[...features.values()].map(featureStatePath)];
  return order.filter((p) => byFile.has(p)).map((p) => stateFile(p, byFile.get(p) ?? []));
}

/** Providers and notifiers a state file declares (to know whether a function body needs that file). */
export function declaredStateNames(doc: ProjectDocument, features: ReadonlyMap<string, string>, path: string): string[] {
  return variablesOf(doc)
    .filter((v) => stateFileOf(v, features) === path)
    .flatMap((v) => [providerName(v), notifierName(v)]);
}
