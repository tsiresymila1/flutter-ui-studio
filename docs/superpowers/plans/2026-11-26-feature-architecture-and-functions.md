# Feature architecture and custom functions — Implementation Plan

> Execute natively (owner asked for no subagents). Spec: `docs/superpowers/specs/2026-11-26-feature-architecture-and-functions-design.md`.

**Goal:** export per-feature clean-architecture layout; functions with Dart bodies written in the studio.
**Architecture:** `ProjectDocument.functions?` (Zod) → pure commands → codegen computes each function's home (feature or shared) and emits one actions file per feature; calls pass `ref`.

## Global Constraints
- `schemaVersion` 1; additive/optional. Function name lowerCamelCase, unique, ≠ `<variable>Provider`; body ≤ 20 000 chars, balanced delimiters; imports match `dart:`/`package:` pattern, ≤ 10.
- Layout: `lib/{main,app}.dart`, `core/theme`, `core/router`, `shared/{widgets,state,actions}`, `features/<screen>/{presentation,application}`; relative imports; files only when non-empty.
- Function signature `void name(WidgetRef ref, [value,] arg1…)`; call sites pass `ref`.
- Run `pnpm lint`, `pnpm typecheck`, `pnpm vitest run` before each commit.

## Review Focus
- Function used by two screens / a component → `shared_actions.dart` (T3 test).
- Rename rewrites calls incl. scaffold and component instance overrides (T2 test).
- Body with unbalanced braces or an unterminated string is refused with a position (T1 test).
- Old project (call without definition) exports a TODO stub in the feature file (T3 test).
- Body that mentions a provider imports the right state file, one that does not adds no unused import (T3 test).

## Tasks
1. **Model** `src/core/document/functions.ts` (+types/schema/validate/index, `functions.test.ts`): `FunctionDefinition`, `functionDefinitionSchema`, `functionBodyError`, `functionImportError`, `callNames`, `functionHomes(doc)`, `defaultFunctionBody`.
2. **Commands** `src/core/commands/function-commands.ts` (+test): `addFunction`, `updateFunction`, `renameFunction` (rewrites calls), `deleteFunction`.
3. **Codegen**: new paths, relative imports, state split, actions per feature, bodies, `ref` first, pubspec packages; refresh goldens/tests.
4. **Preview merge** order for new paths; tests.
5. **UI**: Logic tab (Variables + Functions), body dialog (Monaco/textarea), call inspector button; tests.
6. **Docs + flutter-check**, manual run in the editor + DartPad.
