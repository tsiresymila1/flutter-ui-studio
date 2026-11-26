# Feature architecture and custom functions — design

Status: draft for approval. Project 2 of the logic roadmap (replaces the earlier "flows" + "custom functions" split: functions come first, flows build on them). Date: 2026-11-26. Builds on `2026-11-25-state-and-bindings-design.md`.

## Intent and why
1. The export is flat (`screens/`, `widgets/`, `state/`, `actions/app_actions.dart`). The owner wants a **clean-architecture, per-feature** layout.
2. A `call` action only produces an **empty stub** in `app_actions.dart`, regenerated on every export, so any logic written there is lost. The owner asks how to write a function's content. Answer: **in the studio**, stored in the project document, exported into the right feature file.

## Goals
- Exported code is organised per feature (one feature per screen), with `presentation/` and `application/` layers plus `core/` and `shared/`.
- A function called by an action can have a **Dart body** written in the studio. It survives export, import, undo/redo and duplication, and lands in one actions file per feature.
- A function body can read and write state through `ref` (Riverpod) and use its call arguments.
- Existing projects open unchanged; calls without a definition keep exporting a TODO stub (now in the feature file).

## Non-goals
- `domain/` and `data/` folders (agreed: not generated until needed).
- Running or compiling Dart in the studio, or live diagnostics from DartPad's analyzer (later; the preview shows compile errors).
- Flows (step lists, `if/else`), renaming function parameters, per-function files (agreed: **one file per feature**), generating the user's own business classes.

## Anti-goals
- Hidden logic outside the document; silently dropping a body on export; a body that corrupts the generated file without the studio saying so.

## Constraints
- CLAUDE.md rules (strict TS, Zod, stable ids, undoable commands, model/render/codegen separated, accessible UI).
- Riverpod 3 as in the state design; DartPad preview must still run (merge handles the new paths).
- The studio cannot validate Dart: it only runs a heuristic delimiter check and says so.

## Approaches considered
- **A. Keep one `app_actions.dart`, add bodies.** Smallest, but contradicts the per-feature layout the owner asked for.
- **B. One actions file per feature, function ownership derived from usage (chosen).** No manual scope to maintain; shared when more than one feature (or a component) calls it.
- **C. Owner assigns each function to a feature by hand.** More control, more UI, easy to get inconsistent with real usage.

## Design

### Export layout
```
lib/
  main.dart, app.dart
  core/theme/app_tokens.dart, app_theme.dart
  core/router/app_router.dart
  shared/widgets/<component>.dart
  shared/state/app_state.dart          app-scope variables
  shared/actions/shared_actions.dart   functions used by several features or by components
  features/<screen>/                   <screen> = screen class name without "Screen", snake_case, unique
    presentation/<screen>_screen.dart
    application/<screen>_state.dart    screen-scope variables
    application/<screen>_actions.dart  functions only this screen calls
```
Files appear only when they have content. Relative imports (as today), so the "copy `lib/` into a project" mode keeps working. The router imports `../../features/<f>/presentation/…`. `app_actions.dart` and `lib/state/app_state.dart` disappear (docs + goldens + `scripts/flutter-check.sh` updated). Screen classes keep their names.

### Data model (additive, optional)
```
ProjectDocument.functions?: FunctionDefinition[]
FunctionDefinition = { id: string, name: string, body: string, imports?: string[] }
```
- `name`: lowerCamelCase Dart identifier (`functionNameError`), unique project-wide, and not equal to `<variable>Provider` / a variable's notifier name. `call.name` stays a plain name; a definition is matched **by name**, so existing projects need no migration.
- `body`: Dart statements (≤ 20 000 chars), placed inside the generated function. `imports`: `dart:` or `package:` URIs (validated pattern, ≤ 10), added to the feature file; packages found there are added to the pubspec as `any` and to the manifest.
- Rename = a command that updates the definition **and** every `call.name` (and `call` overrides in component instances) in one undoable step.

### Generated function
```dart
void onLogin(WidgetRef ref, String arg1, String arg2) {
  <body, re-indented>
}
```
Parameters: `ref` always first; then `value` if the widget's event provides one (`bool? value`, `String value`, `double value`); then `arg1…arg4` typed like today (literal or variable argument). The studio shows this signature above the body editor so the author knows the names. The call site passes `ref`: `onPressed: () => onLogin(ref, ref.read(emailProvider), …)`. A screen/component that calls a function is a `ConsumerWidget` (already true when it uses state). Calls without a definition export the stub `// TODO: implement <name>` with the same signature.
The same name used with different parameter lists remains the `codegen/action-signature` error.

### Where a function lives (derived)
Collect the feature that calls it: a call in a screen's tree or scaffold counts for that screen; a call inside a **component definition** counts as shared. Exactly one screen and no component → `features/<screen>/application/<screen>_actions.dart`; otherwise `shared/actions/shared_actions.dart`. Deterministic, recomputed on each export. Moving usage between screens moves the function automatically (the UI says where it will be exported).

### Validation
Heuristic check on save/import and in the commands: delimiters `() [] {}` balanced outside strings and comments, no unterminated string/block comment, body ≤ limit. Failure → command error with the position; the UI shows it inline with the note that the studio cannot compile Dart (use Preview for real errors). Imports and names go through Zod.

### Commands (`function-commands.ts`)
`addFunction`, `updateFunctionBody` (coalesced like text edits), `updateFunctionImports`, `renameFunction` (rewrites calls), `deleteFunction` (calls keep working as stubs). All pure/immer/undoable.

### Editor UI
- Left dock tab **Logic** (replaces "State"): sections **Variables** (existing panel) and **Functions** (list: name, where it will be exported, used-by count, delete).
- Action inspector, `call`: next to the name, **Write function body** / **Edit body** opens a large dialog with the signature line, a code editor (Monaco, as in the Code panel; plain `textarea` fallback offline), an imports list, and the inline check result. Functions called but not defined show "No body yet: exports a TODO stub".
- Keyboard accessible, labelled, same patterns as the State panel.

### Preview and merge
`mergeIntoSingleFile` learns the new paths (order: tokens, theme, state, actions, widgets, screens, router). Function imports are hoisted like others. DartPad's explorer already lists the project tree.

### Testing
Document/schema (definitions, names, imports, body limits, delimiter check incl. strings/comments), commands (add/update/rename rewriting calls and overrides, delete → stub), codegen (goldens for the new layout; one-screen vs shared placement incl. component use; `ref` first; typed params; stub vs body; imports + pubspec package; state file split app/screen), preview-source (merge order with the new paths), UI (Logic tab, body dialog, inline error), `flutter-check.sh` with a showcase that has a function body (analyze + widget test: tapping runs the body and updates state).

## Roadmap
1. State and bindings — **done**.
2. **This project**: feature layout + function bodies.
3. Flows: an event handler becomes an ordered step list (`set`, `call`, `navigate`, `back`, `if/else`); a function call is one step kind.
4. Later: `domain/`/`data/` on demand, analyzer diagnostics in the editor, parameter renaming, graph view.

## Left to the builder
- Monaco loading/fallback details, dialog layout, exact indentation normaliser.
- Feature-directory name collisions beyond `uniqueName`.
- How to detect `package:` names for the pubspec (`any`) and which DartPad-supported packages to warn about.

## Calls made without the owner (to confirm)
- Fixed parameter names (`ref`, `value`, `arg1…`); no renaming yet.
- Ownership is derived from usage (not chosen by hand); a component call makes a function shared.
- Functions matched to calls by name; no migration; stubs for undefined names stay.
- Tab renamed **Logic**; screens/widgets keep class names, only folders change.
- Package imports add `any` to the pubspec.
