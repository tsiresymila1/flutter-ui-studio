# State variables and widget bindings (Riverpod) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native, no subagents: the owner asked for none). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Typed app/screen variables, widget bindings, variable `call` arguments and a `set` action, exported as plain Riverpod 3 and runnable in the DartPad preview.

**Architecture:** `ProjectDocument.state?.variables` (additive, Zod-validated, `id`-referenced) → pure undoable commands → canvas shows initial values → codegen emits `lib/state/app_state.dart`, `ConsumerWidget` screens and `ref.read/watch` calls. Model / commands / render / codegen stay separate.

**Tech Stack:** TypeScript strict, Zod, immer, Vitest, React; generated Dart with `flutter_riverpod` 3.

**Spec:** `docs/superpowers/specs/2026-11-25-state-and-bindings-design.md`

## Global Constraints
- `schemaVersion` stays 1; every addition is optional (old JSON opens unchanged).
- Variable types: `"string" | "int" | "double" | "bool"`; scope `{type:"app"} | {type:"screen", screenId}`; names lowerCamelCase Dart identifiers (`functionNameError`), unique project-wide.
- Binding table: TextField→string, Checkbox/Switch→bool, Slider→double, RadioGroup→int (selected index). Prop name `valueVariable` (variable id).
- Display placeholder `{{state.<name>}}` in `Text.text` and `Button.label` only.
- Riverpod 3 API only (`Notifier`, `NotifierProvider`, `.autoDispose` for screen scope); no codegen, no `StateProvider`.
- Components may reference only app-scope variables; a screen-scope variable is usable only inside its own screen.
- Mutations via commands only; ids via `createId`; no `any`.
- Run `pnpm lint`, `pnpm typecheck`, `pnpm vitest run` before every commit; do not auto-commit (owner asked to commit separately).

## Review Focus
- Variable renamed → exports use the new provider name, bindings (by id) still resolve: test in Task 4.
- Screen-scope variable referenced from another screen (binding, arg, `{{state.x}}`) → rejected/diagnosed: Tasks 1, 2 and 4.
- Slider/RadioGroup bound to a variable whose initial value breaks Flutter's asserts (outside `min..max`, index ≥ options) → clamped in the export with a diagnostic: Task 4.
- Old project JSON without `state` and a project with variables but a deleted screen → imports/opens cleanly: Tasks 1–2.
- Unknown `{{state.nope}}` in a Text → exported literally with `codegen/missing-variable`, never throws: Task 4.

---

### Task 1: Model, schemas and invariants
**Files:** Create `src/core/document/state.ts`; modify `types.ts`, `schema.ts`, `values.ts` (action/args), `props.ts` (valueVariable), `validate.ts`, `index.ts`; test `src/core/document/state.test.ts`.

**Interfaces — Produces:**
- `type StateVariableType = "string"|"int"|"double"|"bool"`; `type StateVariable = { id: string; name: string; type: StateVariableType; initial: string|number|boolean; scope: {type:"app"}|{type:"screen"; screenId: string} }`; `ProjectDocument.state?: { variables: StateVariable[] }`.
- `stateVariableSchema` (Zod, refine: `initial` matches `type`, int is integer, name via `functionNameError`), `stateSchema`.
- `variableDartType(t: StateVariableType): "String"|"int"|"double"|"bool"`; `getVariable(doc, id): StateVariable | undefined`; `variablesOf(doc): StateVariable[]`.
- `BINDING_TYPES: Record<"TextField"|"Checkbox"|"Switch"|"Slider"|"RadioGroup", StateVariableType>`.
- Actions: `actionArgSchema` gains `{type:"variable", variableId}`; `actionSchema` gains `{type:"set", variableId, value: string|number|boolean}`.
- `STATE_PLACEHOLDER_PATTERN = /\{\{\s*state\.([a-z][A-Za-z0-9]*)\s*\}\}/g` and `statePlaceholderNames(text): string[]`.

- [ ] Write failing tests: schema accepts a valid variable; rejects `initial` of the wrong type, non-integer int, bad/reserved name; `parseProject` of JSON without `state` still ok; `validateInvariants` reports duplicate variable ids/names, `screenId` of a missing screen, `valueVariable` pointing at a missing variable or a wrong-typed one (e.g. Switch bound to a string), `set` value/arg of the wrong type, a screen-scope variable used in a different screen, a component node using a screen-scope variable.
- [ ] Run `pnpm vitest run src/core/document/state.test.ts` → FAIL.
- [ ] Implement the types/schemas above; `structure` schema gets `state: stateSchema.optional()`; add `valueVariable: z.string().min(1).optional()` to the five widget schemas; extend `validateInvariants` with the rules (walk screens/components with `walkProjectNodes`, read variable ids from props, `call.args`, `set`).
- [ ] Run tests + `pnpm typecheck` → PASS. Commit: `feat: state variables model and validation`.

### Task 2: References and commands
**Files:** Create `src/core/commands/state-commands.ts`, test `state-commands.test.ts`; modify `src/core/document/validate.ts` (`NodeReferences.variableIds`), `registry.ts` (`collectReferences` for the five widgets + actions), `node-commands.ts` (`referenceError`), `screen-commands.ts` (`deleteScreen`), `commands/index.ts`.

**Interfaces — Produces:** `addVariable(doc, {name, type, initial, scope}): CommandResult`, `updateVariable(doc, id, patch: {name?; initial?; scope?}): CommandResult` (coalesceKey `var:${id}`; `type` change rejected with `in-use` when used), `deleteVariable(doc, id): CommandResult` (`in-use` with count while referenced); `nodeReferences(node).variableIds: string[]`; `referenceError` reports unknown variable ids and type/scope mismatches (same helper as invariants — share one function in `state.ts`: `variableUseError(doc, variable, expectedType, screenId | componentId)`).

- [ ] Write failing tests: add/update/delete happy paths and undo labels; name collision → `duplicate-id`; delete while bound / used in `set` / call arg / `{{state.x}}` → `in-use`; `setNodeProp` binding a Switch to a string variable → `invalid-reference`; `deleteScreen` removes its screen-scope variables and clears bindings, `set` actions and variable args that point at them (same undoable command), leaves app-scope ones.
- [ ] Run → FAIL. Implement. Run → PASS. Commit: `feat: state variable commands and reference checks`.

### Task 3: Canvas rendering
**Files:** Modify `src/features/canvas/preview/render-node.tsx` (`RenderContext.variables?`), canvas callers that build the context (`Canvas.tsx`, tests); test `src/features/canvas/state.render.test.tsx`.

**Interfaces — Consumes:** `getVariable`, `statePlaceholderNames`. **Produces:** `RenderContext.variables: Readonly<Record<string, StateVariable["initial"]>>` keyed by variable name; `interpolateState(text, vars): string`.

- [ ] Failing render tests: a Switch/Checkbox/Slider/RadioGroup bound to a variable renders the variable's initial value; `Text "Hi {{state.name}}"` renders `Hi Ana`; unknown name stays literal; Button label interpolates.
- [ ] Implement (bound `valueVariable` overrides the static prop; TextField shows initial as its hint line text). Run → PASS. Commit: `feat: canvas shows variable initial values`.

### Task 4: Codegen
**Files:** Create `src/core/codegen/state.ts` (state file + helpers); modify `generate.ts` (Ctx flags, widget generators, `resolveAction`, `genScreen`, project files), `serializers.ts` if needed; tests `src/core/codegen/state.test.ts` + golden `__golden__/login_state_screen.dart`.

**Interfaces — Produces:** `generateStateFile(doc): ExportFile` → `lib/state/app_state.dart` with, per variable, `class <Pascal>Notifier extends Notifier<T> { @override T build() => <initial>; void set(T value) => state = value; }` and `final <name>Provider = NotifierProvider<…>(<Pascal>Notifier.new);` (`NotifierProvider.autoDispose` for screen scope); `Ctx.usesState: boolean` (file becomes `ConsumerWidget` with `build(BuildContext context, WidgetRef ref)` and imports `package:flutter_riverpod/flutter_riverpod.dart` + `../state/app_state.dart`); diagnostics `codegen/missing-variable`, `codegen/state-range`.

- [ ] Failing tests (assert on generated Dart strings): login form (two bound TextFields + Button `call onLogin` with two variable args) → `TextFormField(initialValue: ref.read(emailProvider), onChanged: (v) => ref.read(emailProvider.notifier).set(v)`, `onLogin(ref.read(emailProvider), ref.read(passwordProvider))`, stub `void onLogin(String arg1, String arg2) {}` in `app_actions.dart`; Switch bound → `value: ref.watch(p)` + `onChanged` write then the stored action; `set` action → `ref.read(p.notifier).set(<literal>)`; Text interpolation → `'Hi ${ref.watch(nameProvider)}'`; screen without state stays `StatelessWidget`; renamed variable → new provider name; screen-scope uses `.autoDispose`; slider initial outside `min..max` clamped + diagnostic; unknown `{{state.nope}}` literal + diagnostic; `main.dart` has `ProviderScope`; pubspec has `flutter_riverpod: ^3.0.0` and the SDK floor from `DART_FOR_FLUTTER`; manifest lists `flutter_riverpod`.
- [ ] Run → FAIL. Implement. Verify the exact Riverpod 3 minimum Dart/Flutter on pub.dev and add the `DART_FOR_FLUTTER` entry accordingly. Run → PASS; refresh the golden deliberately. Commit: `feat: Riverpod state export`.

### Task 5: Preview merge and compile check
**Files:** Modify `src/features/code/preview-source.ts` (`mergeIntoSingleFile` order: `lib/state/` after tokens/theme; `runApp(const ProviderScope(child: App()))` when any file imports Riverpod), `previewPubspec` already loosens versions; test `preview-source.test.ts`; extend `src/core/document/showcase-fixture.ts` with a state demo screen; `scripts/flutter-check.sh` + `scripts/flutter_smoke_test.dart` (enter text, toggle, press).

- [ ] Failing test: merged single file for a state project has one import block, one `main`, `ProviderScope`, compiles in order. Implement. Run `pnpm vitest run`.
- [ ] Run `scripts/flutter-check.sh` (needs Flutter + network): expect `flutter analyze` clean and the smoke test green. Also analyze the preview source through `https://stable.api.dartpad.dev/api/v3/analyze` (body `{"source": …}`): 0 errors.
- [ ] Commit: `feat: state in preview and flutter check`.

### Task 6: Editor UI
**Files:** Create `src/features/editor/StatePanel.tsx` (+ test in `ui.test.tsx` style); modify `EditorShell.tsx`/left dock tab list, `src/features/inspector/control-field.tsx` and `controls.tsx` (new `variable` control kind + `set` action type + variable arg), `registry.ts` (`valueVariable` property with `{kind:"variable"}` control on the five widgets; not exposable), `PropertyControl` type.

**Interfaces — Consumes:** commands from Task 2. **Produces:** `VariableControl` (select filtered by `BINDING_TYPES`, option "None"); `StatePanel` (list, add, rename, type, initial, scope, delete with `in-use` error shown inline, labelled and keyboard operable).

- [ ] Failing UI tests: State tab adds a variable and shows it; deleting a bound one shows the inline error; inspector of a Switch lists only bool variables; the call-arg editor offers "Variable"; the static value field is disabled when bound; a11y test (axe) for the panel.
- [ ] Implement. Run full suite + lint + typecheck. Commit: `feat: State panel and bindings in the inspector`.

### Task 7: Docs and end-to-end check
**Files:** Modify `docs/EDITOR_MODEL.md`, `docs/DART_CODEGEN.md`, `docs/USER_GUIDE.md`, `docs/ROADMAP.md` (T025), `docs/RELEASE.md`.

- [ ] Document model, rules, codegen layout, UI, limits (no runtime state in the canvas; TextField reset not supported; screen-scope = autoDispose).
- [ ] Manual: run the dev server, build the login form in the editor, open **Preview**, type in both fields, press the button, confirm the stub is called with the typed values (console print in the stub body is not possible: assert through a `Text` bound to a variable updated by `set`). Report results honestly.
- [ ] Commit: `docs: state and bindings`.
