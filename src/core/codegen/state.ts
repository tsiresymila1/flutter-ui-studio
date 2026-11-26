import { variableDartType, variablesOf, type ProjectDocument, type StateVariable, type StateVariableValue } from "@/core/document";
import { printExpr } from "./dart-ast";
import { SHARED_STATE_PATH, featureStatePath, stateFileOf } from "./layout";
import { dartString, toPascalCase } from "./serializers";

export const RIVERPOD_IMPORT = "package:flutter_riverpod/flutter_riverpod.dart";

export const providerName = (v: StateVariable): string => `${v.name}Provider`;
/** How code refers to the provider: a component variable is a family keyed by the instance (`_scope`). */
export const providerRef = (v: StateVariable): string => (v.scope.type === "component" ? `${providerName(v)}(_scope)` : providerName(v));
export const notifierName = (v: StateVariable): string => `${toPascalCase(v.name)}Notifier`;

/** A variable value as Dart source (`'text'`, `3`, `0.5`, `true`). Doubles always print a decimal point. */
export function stateLiteral(type: StateVariable["type"], value: StateVariableValue): string {
  if (type === "json") return `jsonDecode(${printExpr(dartString(String(value)), 0, 0)})`;
  if (type === "string") return printExpr(dartString(String(value)), 0, 0);
  if (type === "bool") return value === true ? "true" : "false";
  if (type === "double") return Number.isInteger(value) ? `${value}.0` : String(value);
  return String(value);
}

function stateFile(path: string, variables: readonly StateVariable[]): { path: string; content: string } {
  const lines = [...(variables.some((v) => v.type === "json") ? ["import 'dart:convert';", ""] : []), `import '${RIVERPOD_IMPORT}';`, ...(variables.some((v) => v.persist === true && v.scope.type === "app") ? ["", "import 'persistence.dart';"] : []), ""];
  for (const v of variables) {
    const type = variableDartType(v.type);
    const component = v.scope.type === "component";
    const screen = v.scope.type === "screen";
    const key = printExpr(dartString(`state.${v.name}`), 0, 0);
    const initial = stateLiteral(v.type, v.initial);
    const kept = v.persist === true && v.scope.type === "app";
    lines.push(
      component
        ? `/// One copy per instance of the component: \`scope\` identifies the instance.\nclass ${notifierName(v)} extends Notifier<${type}> {\n  ${notifierName(v)}(this.scope);\n\n  final Object scope;\n`
        : `${screen ? "/// Resets when its screen leaves the tree.\n" : ""}class ${notifierName(v)} extends Notifier<${type}> {`,
      "  @override",
      `  ${type} build() => ${kept ? `Persistence.read${toPascalCase(v.type)}(${key}, ${initial})` : initial};`,
      "",
      ...(kept ? [`  void set(${type} value) {`, "    state = value;", `    Persistence.write(${key}, value);`, "  }"] : [`  void set(${type} value) => state = value;`]),
      "}",
      "",
      component
        ? `final ${providerName(v)} = NotifierProvider.autoDispose.family<${notifierName(v)}, ${type}, Object>(${notifierName(v)}.new);`
        : `final ${providerName(v)} = NotifierProvider${screen ? ".autoDispose" : ""}<${notifierName(v)}, ${type}>(${notifierName(v)}.new);`,
      "",
    );
  }
  return { path, content: lines.join("\n") };
}

/**
 * One file per scope: app-scope variables in `lib/shared/state/app_state.dart`, each screen's own in its feature's
 * `application/<feature>_state.dart`. Files exist only when they declare something.
 */
export function generateStateFiles(doc: ProjectDocument, features: ReadonlyMap<string, string>, componentStates: ReadonlyMap<string, string> = new Map()): { path: string; content: string }[] {
  const byFile = new Map<string, StateVariable[]>();
  for (const v of variablesOf(doc)) byFile.set(stateFileOf(v, features, componentStates), [...(byFile.get(stateFileOf(v, features, componentStates)) ?? []), v]);
  const persistent = variablesOf(doc).some((v) => v.persist === true && v.scope.type === "app");
  const order = [SHARED_STATE_PATH, ...[...features.values()].map(featureStatePath), ...[...componentStates.values()]];
  return [...order.filter((p) => byFile.has(p)).map((p) => stateFile(p, byFile.get(p) ?? [])), ...(persistent ? [persistenceFile()] : [])];
}

export const PERSISTENCE_PATH = "lib/shared/state/persistence.dart";
export const hasPersistedState = (doc: ProjectDocument): boolean => variablesOf(doc).some((v) => v.persist === true && v.scope.type === "app");

/** Persisted variables live in `flutter_secure_storage`: read once before `runApp`, written through on every change. */
function persistenceFile(): { path: string; content: string } {
  return {
    path: PERSISTENCE_PATH,
    content: [
      "import 'package:flutter_secure_storage/flutter_secure_storage.dart';",
      "",
      "/// Variables marked \"keep between launches\": loaded from the device's secure storage once at startup, written on every change.",
      "abstract final class Persistence {",
      "  static const FlutterSecureStorage _storage = FlutterSecureStorage();",
      "  static Map<String, String> _values = {};",
      "",
      "  /// Call before `runApp`. If the storage is unavailable the variables keep their initial values.",
      "  static Future<void> load() async {",
      "    try {",
      "      _values = await _storage.readAll();",
      "    } catch (_) {}",
      "  }",
      "",
      "  static String readString(String key, String fallback) => _values[key] ?? fallback;",
      "  static int readInt(String key, int fallback) => int.tryParse(_values[key] ?? '') ?? fallback;",
      "  static double readDouble(String key, double fallback) => double.tryParse(_values[key] ?? '') ?? fallback;",
      "  static bool readBool(String key, bool fallback) => switch (_values[key]) {",
      "        'true' => true,",
      "        'false' => false,",
      "        _ => fallback,",
      "      };",
      "",
      "  static void write(String key, Object value) {",
      "    _values[key] = value.toString();",
      "    _storage.write(key: key, value: value.toString()).catchError((Object _) {});",
      "  }",
      "}",
      "",
    ].join("\n"),
  };
}

/** Providers and notifiers a state file declares (to know whether a function body needs that file). */
export function declaredStateNames(doc: ProjectDocument, features: ReadonlyMap<string, string>, path: string, componentStates: ReadonlyMap<string, string> = new Map()): string[] {
  return variablesOf(doc)
    .filter((v) => stateFileOf(v, features, componentStates) === path)
    .flatMap((v) => [providerName(v), notifierName(v)]);
}
