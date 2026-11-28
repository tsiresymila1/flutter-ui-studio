# Dart editor analysis and completion — short design

**Status:** approved in substance (user: "il faut pouvoir faire l'analyse de code, autocompletion based on props si possible" + "continue")

## Intent
The Dart body editors (functions and custom widgets) use Monaco with the built-in `dart` language, which provides no completion or diagnostics. Users want analysis and completion, especially completion of the props available in the widget/function body.

## Goals
- Completions for the current props / function parameters, plus project variables, functions and common Dart/Flutter snippets.
- Inline diagnostics for structural problems (unbalanced delimiters, unterminated strings/comments) at the exact position.
- Same behaviour in both editors, offline, with no new dependency.

## Non-goals
- A real Dart analyser / LSP in the browser (would need a server-side Dart process or a WASM analyser).
- Type checking of arbitrary Dart code; the markers stay "looks structurally fine", as the existing `functionBodyError` checks.

## Constraints
- Monaco is loaded from a CDN through `@monaco-editor/react`; all integration happens in `onMount` with the `monaco` instance it passes.
- No new pubspec/npm package, no external service, local-first.
- Editors keep their existing structural validation before saving a draft.

## Approaches
- **A — Monaco language provider from studio data (chosen).** Register a completion provider per editor instance that offers the props/params in scope, project names and snippets, and set markers from a positioned scanner. Cheap, offline, directly answers "completion based on props".
- **B — server-side `dart analyze` via the preview service** (rejected): real type errors, but needs Flutter on the server, network/pub get, latency, and still no completion.
- **C — WASM Dart analyser** (rejected): heavy, not available offline here.

## Design
- New `src/features/code/dart-intellisense.ts`: pure `dartSuggestions(extra)` and `dartMarkers(source)` with framework-neutral types.
- `BodyEditor` accepts `suggestions?: DartSuggestion[]`; on mount it registers a completion provider scoped to its own model, applies markers from `dartMarkers`, and subscribes to model changes; disposables are cleaned up on unmount.
- Custom widget editor passes its props (with Dart types as detail) plus project variables/functions; function editor passes its parameters plus the same project names.
- Diagnostics use Monaco markers under owner `studio-dart`; the existing `functionBodyError` still gates saving.
