# Action flows (FlutterFlow-style) — design

Status: approved in conversation ("on attaque", full scope incl. async). Date: 2026-11-27. Builds on the state and functions designs.

## Intent
An event runs an **ordered chain of steps** edited visually (like FlutterFlow's Action Flow Editor): navigate, update a variable, call a function (with an output variable, optionally awaited, with an error branch), `if / else` with a condition builder, snackbar, wait, terminate. This answers "pass what the user typed to a function / change state / branch on it" without writing Dart, and Dart stays one step away (functions).

## Goals
- A new action type `flow` accepted wherever an action is. Existing actions stay valid (no migration); the editor can convert a simple action into a one-step flow.
- Operands (value sources): specific value, state variable, the **event value** (text typed, switch state, slider value), output of an earlier call step.
- Conditions: comparisons (`= ≠ < ≤ > ≥`) combined with `and` / `or` / `not`.
- Async: a function may return `Future<T>`; the flow awaits it; failure runs an "on error" branch. `context.mounted` is checked after awaits.
- Readable Dart: each flow is exported as a private method of the screen/component (`_flow1(context, ref, value)`), the widget just calls it.

## Non-goals (v1)
Built-in API/backend calls, "On page load" trigger, dialogs / bottom sheets / clipboard, lists and objects, parallel branches, loops.

## Data model (additive)
```
Action += { type: "flow", steps: Step[] }      // 1..50 steps
Operand = {type:"value", value} | {type:"variable", variableId} | {type:"event"} | {type:"output", name}
Condition = {type:"compare", left, op: eq|ne|lt|le|gt|ge, right} | {type:"and"|"or", items: Condition[] (≥2)} | {type:"not", item}
Step = {type:"navigate", screenId, mode, params?} | {type:"back"}
     | {type:"update", variableId, op: set|increment|decrement|toggle|reset, value?: Operand}
     | {type:"call", name, args?: Operand[] (≤4), output?: {name, type}, await?: boolean, onError?: Step[]}
     | {type:"if", condition, then: Step[], else?: Step[]}
     | {type:"snackbar", message}      // may use {{state.x}}
     | {type:"wait", ms}               // 1..60000
     | {type:"terminate"}
```
Rules (checked by `flowErrors`, in `validateInvariants` and the commands): variables exist and are visible (screen scope / components app-only); `update`: `set` needs a type-compatible operand (double accepts int), increment/decrement need int/double, toggle needs bool, reset takes none; compare operands are comparable (numbers with numbers, string/bool with same type; `< ≤ > ≥` numbers only); `event` only where the widget gives a value (`TextField.onChanged/onSubmitted` string, `Checkbox/Switch.onChanged` bool, `Slider.onChanged` double, `RadioGroup.onChanged` string); `output` refers to an earlier call step output in scope (names lowerCamelCase, unique, not `ref/context/value`); `onError` only with `await`; steps after `terminate` are rejected.

## Dart generation
- Method `Future<void> _flowN(BuildContext context, WidgetRef ref, <event param>) async { … }` (sync `void` without awaits; `context`/`ref` only when used). Inside list/grid item templates (row data) the flow is an inline closure instead.
- `update`: `ref.read(p.notifier).set(…)`; increment/decrement `ref.read(p) ± operand`; toggle `!ref.read(p)`; reset to the initial value. `if` → `if (…) { } else { }`. `snackbar` → `ScaffoldMessenger.of(context).showSnackBar(…)`. `wait` → `await Future<void>.delayed(…)`. `terminate` → `return;`.
- `call`: `final T out = await fn(ref, …)`; with `onError`: `try { … } catch (_) { <steps>; return; }`. After any `await`, a guard `if (!context.mounted) return;` precedes the next step. Functions get the return type from their call sites (`void`, `T`, `Future<void>`, `Future<T>`); two uses with different returns are `codegen/action-signature`; stubs `return <default>;`.
- Flutter floor and Riverpod: flows that use state/functions need `WidgetRef` as before.

## Editor
Action property → type **Flow** (or "Open in flow editor" on a simple action) → dialog "Action flow": vertical cards with a "+" between them, nested branches under `if`, operand pickers (Value / Variable / Event value / Output of …), condition builder (rows, all/any, not). The event-value option appears only when the widget provides one. Valid edits commit as you go (undoable); the editor never writes an invalid flow.

## Testing
Schema/rules (types, scoping, outputs, terminate, event), commands (setNodeProp with flows, rename function rewrites flow calls, delete screen strips navigate steps, delete variable in use), codegen (methods, all step kinds, awaits + mounted guard, try/catch, return types, inline closure in lists), real SDK check (`flutter test`: type → condition → set → navigate), UI tests (add steps, branch editing, event option availability), a11y.


## Update 2026-11-27: node-graph editor (supersedes "Editor" above)
The card-list dialog was replaced by an n8n-style graph editor after review (see `docs/superpowers/plans/2026-11-27-flow-graph-editor.md`): flows are stored as `{ nodes, edges, start }`, converted to the structured steps for validation/export; `repeat` and `while` loops added; full-screen overlay with Radix selects only (no native `<select>`); `@xyflow/react` for the canvas. The legacy `steps` form is still accepted.
