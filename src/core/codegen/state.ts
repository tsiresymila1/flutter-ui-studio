import { variableDartType, variablesOf, type ProjectDocument, type StateVariable, type StateVariableValue } from "@/core/document";
import { printExpr } from "./dart-ast";
import { dartString, toPascalCase } from "./serializers";

export const RIVERPOD_IMPORT = "package:flutter_riverpod/flutter_riverpod.dart";
export const STATE_PATH = "lib/state/app_state.dart";
/** Relative import of the state file from `lib/screens/` and `lib/widgets/`. */
export const STATE_IMPORT = "../state/app_state.dart";

export const providerName = (v: StateVariable): string => `${v.name}Provider`;
export const notifierName = (v: StateVariable): string => `${toPascalCase(v.name)}Notifier`;

/** A variable value as Dart source (`'text'`, `3`, `0.5`, `true`). Doubles always print a decimal point. */
export function stateLiteral(type: StateVariable["type"], value: StateVariableValue): string {
  if (type === "string") return printExpr(dartString(String(value)), 0, 0);
  if (type === "bool") return value === true ? "true" : "false";
  if (type === "double") return Number.isInteger(value) ? `${value}.0` : String(value);
  return String(value);
}

/** `lib/state/app_state.dart`: one `Notifier` + provider per variable (screen-scope ones are `autoDispose`). `null` without variables. */
export function generateStateFile(doc: ProjectDocument): { path: string; content: string } | null {
  const variables = variablesOf(doc);
  if (variables.length === 0) return null;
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
  return { path: STATE_PATH, content: lines.join("\n") };
}
