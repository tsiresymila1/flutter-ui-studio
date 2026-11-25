# State variables and widget bindings (Riverpod) — design

Status: draft for approval. Project 1 of 3 (see *Roadmap*). Date: 2026-11-25.

## Intent and why
Today an interaction is a single `Action` (`navigate | back | call`) and `call` can only pass **literal** arguments. A form (`TextField`, `Checkbox`, `Switch`, `Slider`, `RadioGroup`) holds no value the app can read, so there is no way to hand "what the user typed" to a function when a button is pressed, and no equivalent of `setState`. The product owner wants to describe this *visually*: define state, bind widgets to it, then (project 2) describe a flow of steps with conditions and custom code. State management in the exported app is **Riverpod**.

This project delivers the state layer and the first useful actions on it, so a form already works end to end:
1. Declare typed **variables** (app-wide or per screen).
2. **Bind** form widgets to variables; show variables in `Text`/`Button` labels.
3. Let the existing `call` action pass **variables** as arguments, and add a `set` action (the `setState` equivalent) that writes a literal to a variable.
4. Export a Riverpod app that runs in the DartPad preview.

## Goals
- A button can call `onLogin(email, password)` with the current values of two bound `TextField`s.
- A `Switch`/`Checkbox` bound to a variable changes what other widgets show (via `{{state.x}}`).
- Generated code is plain, readable Riverpod 3 (`Notifier` / `NotifierProvider`), no code generation, no hidden state.
- The project document stays the source of truth: variables, bindings and actions are data, validated with Zod, edited through undoable commands, reference-checked on edit and import.
- Existing projects open unchanged (everything is optional and additive; `schemaVersion` stays 1).

## Non-goals (this project)
- Flows: step lists, `if/else`, sequences (project 2). Custom function bodies (project 3).
- Async, loading/error states, persistence, lists/objects as variable types.
- Running state in the editor canvas (the canvas shows initial values; DartPad runs the real app).
- `StateProvider`, `riverpod_generator`, `flutter_hooks`, other state libraries.
- Clearing/resetting a bound `TextField` from an action (needs a controller; later).

## Anti-goals
- Arbitrary Dart authored in this project; variables that exist only in generated code; UI components owning state that is not in the document.

## Constraints
- CLAUDE.md rules: strict TypeScript, Zod at trust boundaries, stable IDs, undoable commands, model / state / render / codegen separated, accessible controls.
- Riverpod 3 API only. DartPad's package set includes `flutter_riverpod` (3.x), so the preview works with `flutter_riverpod: any` (see `previewPubspec`).
- Raises the Flutter/Dart floor for projects that use state (Riverpod 3 needs a recent Dart; the builder verifies the exact minimum on pub.dev and extends `DART_FOR_FLUTTER`).

## Approaches considered
- **A. Enrich `call` only** (variable args + a set action, no steps). Smallest, but no path to conditions/sequences.
- **B. Step list per event** (chosen direction for the whole feature): every event handler is an ordered list of steps (`set`, `call`, `navigate`, `if/else`). Project 1 builds the state layer B needs and ships the first two step kinds as plain actions; project 2 wraps `Action` into a step list (an old single action = one step).
- **C. Node-graph editor**: heavier, buildable later over the same data as B.
The owner picked B, with custom Dart functions authored in the studio (project 3). Riverpod is the state library.

## Design

### Data model (all additive/optional)
```
ProjectDocument.state?: { variables: StateVariable[] }
StateVariable = {
  id: string                       // stable, createId("var")
  name: string                     // lowerCamelCase Dart identifier, not a keyword, unique across the project
  type: "string" | "int" | "double" | "bool"
  initial: string | number | boolean   // must match `type` (int = integer)
  scope: { type: "app" } | { type: "screen", screenId: string }
}
```
Widget props (optional, strict-object additions):
- `TextField.valueVariable` → `string`; `Checkbox.valueVariable`, `Switch.valueVariable` → `bool`; `Slider.valueVariable` → `double`; `RadioGroup.valueVariable` → `int` (selected index).
- When bound, the variable's `initial` replaces the widget's own static value in the canvas and in the export; the inspector shows the static field as "Bound to <name>".
Actions:
- `call.args[]` gains `{ type: "variable", variableId }` beside the literal kinds (max 4 args kept). The stub signature takes the variable's Dart type.
- New action `{ type: "set", variableId, value }` (literal matching the variable type). Allowed wherever `Action` is allowed.
Text interpolation: `{{state.<name>}}` inside `Text.text` and `Button.label`. The `state.` prefix keeps it distinct from list-item `{{field}}` placeholders (which win inside list items only when un-prefixed). Unknown names are a codegen error diagnostic (`codegen/missing-variable`), exported as the literal text.

### Rules (validated in commands, import and `validateInvariants`)
- Names unique project-wide (screen-scoped too: provider names are top-level in `app_state.dart`), valid identifier, not colliding with action stub names or each other's `<name>Provider`.
- Binding type matches the widget table above; `set`/`variable` args must match type.
- A component body may only reference **app-scope** variables (components are shared, a screen scope would be ambiguous). `valueVariable` is not exposable as a component parameter (like `action`).
- `deleteVariable` fails with `in-use` while referenced (same pattern as color tokens). `deleteScreen` removes that screen's variables and clears every binding/action pointing at them inside the same undoable command (same pattern as navigate actions).
- Changing a variable's `type` is rejected while it is bound/used; rename updates nothing else because references use `id`.

### Commands (`src/core/commands/state-commands.ts`)
`addVariable`, `updateVariable` (name/initial coalesced like token edits), `deleteVariable`; binding and actions reuse `setNodeProp(s)` with new reference checks in `referenceError`. All pure, immer, tested.

### Code generation
- New `lib/state/app_state.dart` (only when variables exist):
  ```dart
  class EmailNotifier extends Notifier<String> {
    @override String build() => '';
    void set(String value) => state = value;
  }
  final emailProvider = NotifierProvider<EmailNotifier, String>(EmailNotifier.new);
  ```
  Screen-scoped variables use `NotifierProvider.autoDispose` (they reset when the screen leaves the tree).
- A screen/component file that touches state becomes a `ConsumerWidget` (`build(BuildContext context, WidgetRef ref)`); others stay `StatelessWidget`.
- Reads: display (`{{state.x}}`) → `ref.watch(xProvider)` inside a `'…${…}'` string; actions → `ref.read(xProvider)`.
- Bound `Checkbox`/`Switch`/`Slider`/`RadioGroup`: `value: ref.watch(p)`, `onChanged: (v) => ref.read(p.notifier).set(v…)`; the action stored in `onChanged` (if any) runs after the write.
- Bound `TextField` exports `TextFormField(initialValue: ref.read(p), onChanged: (v) => ref.read(p.notifier).set(v), …)`: the form field keeps its text across rebuilds without a controller.
- `set` action → `ref.read(p.notifier).set(<literal>)`; `call` with a variable arg → `onLogin(ref.read(emailProvider), ref.read(passwordProvider))`; stubs in `app_actions.dart` get the typed parameters.
- `main.dart` wraps the app in `ProviderScope`; pubspec adds `flutter_riverpod: ^3.0.0` (floor verified by the builder); manifest lists the package; the single-file merge (`mergeIntoSingleFile`) emits `ProviderScope` when needed. The DartPad pubspec rewrite already loosens versions.

### Editor UI
- New left-dock tab **State**: variable list (name, type, initial, scope select with app/screens), add/delete, in-use counts. Keyboard accessible, labelled, inline errors (same patterns as the Theme panel).
- Inspector: a `variable` control kind ("Bind to variable", filtered by type, "None") on bindable props; the action control gains the `set` type and a Variable choice per call argument.
- Canvas: bound widgets and `{{state.x}}` render the variable's initial value. No runtime state in the canvas.

### Testing
Command tests (add/update/delete, in-use, screen delete cascade), schema/validation tests (import with dangling variable ids, type mismatches), codegen tests (golden for a login form; `ConsumerWidget` only when needed; typed stubs), canvas render test (bound initial values, interpolation), preview-source test (ProviderScope merge, pubspec), `scripts/flutter-check.sh` extended with a showcase screen that uses state (analyze + widget test of typing and pressing).

## Roadmap (forward constraints)
1. **This project.** State, bindings, variable args, `set`.
2. **Flows.** `Action` becomes a step list per event: `set`, `call`, `navigate`, `back`, `if/else` over variable comparisons; a pre-existing single action reads as a one-step flow. Project 1 keeps `set`/`call`/`navigate` as separate, self-contained action kinds so they become steps unchanged.
3. **Custom functions.** Studio-defined functions (name, typed params, Dart body edited in Monaco) exported to `lib/actions/custom_actions.dart`; `call` targets them. The studio does not execute Dart; DartPad compiles it and reports errors.
4. Later: graph view over flows, async + loading state, list variables, resetting bound fields.

## Left to the builder
- Exact Riverpod 3 / Dart / Flutter minimums and the `DART_FOR_FLUTTER` entry.
- Dart identifier rules for provider/notifier names (collisions with `Notifier` suffixes), file layout details, inspector layout of the State tab.
- How `{{state.x}}` extends `PLACEHOLDER_PATTERN` without breaking list placeholders.

## Calls made without the owner (to confirm)
- Variable types limited to `string|int|double|bool`.
- Screen scope = `autoDispose` provider (resets when leaving the screen); components limited to app scope.
- `TextFormField` for bound text fields (no controller); no reset-from-action yet.
- `{{state.name}}` syntax for display; `set` takes a literal only (no expressions until flows).
- Variable names unique project-wide.
