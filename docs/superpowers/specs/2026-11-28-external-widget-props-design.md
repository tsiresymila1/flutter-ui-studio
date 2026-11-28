# External-library widgets — short design

**Status:** approved (user chose option A)

## Intent
Users want to drop widgets from packages such as `audioplayers`, `video_player` and `carousel_slider` into a screen, including a custom bottom bar. Today this is possible by writing a Custom widget in Dart with imports, but props are limited to text/number/bool/color/slot and a custom widget cannot occupy the Scaffold bottom slot.

## Goals
- Give custom widgets the prop types external packages need: an imported **asset** and a **choice (enum)** whose values can be plain strings or raw Dart tokens.
- Let a custom widget occupy `Scaffold.bottomNavigationBar` (a "custom bottom bar").
- Keep the generic mechanism: no per-package code in the studio, works for future packages too.

## Non-goals
- Native, package-specific widgets in the built-in registry (option B).
- Rendering the real external widget on the DOM canvas — it stays a labelled placeholder, as custom widgets do today.
- Flow-action props on custom widgets (follow-up); the Dart body can still define its own buttons/callbacks.

## Constraints
- `schemaVersion` stays 1; all additions are optional.
- Existing custom widget definitions and instances stay valid; a prop type change drops an incompatible default rather than coercing it.
- Package imports already flow into `pubspec.yaml` via `importedPackages(doc)` — do not duplicate that.
- Values remain `string | number | boolean`, so no schema change to instance props.

## Design
- **Prop `asset`** — value is an asset id. Codegen passes the asset path as a Dart string (`Image.asset(poster)`), marks the asset used and diagnoses a missing asset. Inspector reuses the existing `AssetControl`.
- **Prop `select`** — the definition gains `options: { value, label? }[]` and `raw?: boolean`. Value is one option. Codegen emits a Dart string literal by default, or the raw token when `raw` is true (`PlayerMode.mediaPlayer`). Inspector uses `SimpleSelect`. No default unless it is one of the options.
- **Scaffold `customBottomBar`** — `{ widgetId, values: Record<string, string | number | boolean> }`. Mutually exclusive with `bottomNav` and `bottomAppBar`. Exported as `bottomNavigationBar: <CustomWidgetClass>(...)` with the chosen values; docked FABs keep requiring a bottom app bar. Canvas shows a bar-height placeholder. Deleting a custom widget used as a bar is refused like any other use.

## Builder calls
- Keep `values` on the bar rather than nesting a full `CustomWidget` node in the scaffold: simpler schema, validation and codegen reuse.
- `raw` select values are limited to a Dart identifier / dotted identifier / enum token pattern to avoid injecting arbitrary code.
