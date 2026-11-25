# Dart Code Generation

## Goal
Generate readable, deterministic Flutter Dart source from the project document.

## Requirements
- Pure function: document + options -> Dart source files.
- No React, browser, or editor-state dependencies.
- Stable formatting and import ordering.
- Clear widget nesting and sensible trailing commas.
- Editor-only metadata is omitted.
- Unsupported widgets/properties produce diagnostics; never silently produce misleading code.

## Generation stages
1. Validate project document.
2. Resolve widget registry and required imports.
3. Generate screen/widget expressions recursively.
4. Generate theme and reusable components (later milestone).
5. Emit file structure and export manifest.
6. Run formatter when available; formatter is optional for browser-only generation.

## Formatting and targets
- No `dart_style` in the browser: codegen includes its own deterministic pretty-printer. Output is formatted by construction; `dart format` remains optional on the user's side.
- Each screen is wrapped as `Scaffold(body: SafeArea(child: <root>))`; the wrapper is not part of the document.
- Option `minFlutterVersion`: `Row`/`Column` `spacing` uses the `spacing:` parameter (Flutter >= 3.27); for older targets emit `SizedBox` separators.
- Validation gate: golden outputs should pass `flutter analyze` when a Flutter SDK is available.

## Output target
Initial export can be a Dart file per screen plus `README.md` describing required Flutter packages. Later export a complete Flutter project template.

## Example mapping
- Text -> `Text('...')`
- Column -> `Column(children: [...])`
- Row -> `Row(children: [...])`
- Padding -> `Padding(padding: EdgeInsets.all(...), child: ...)`
- Container -> `Container(width: ..., decoration: ..., child: ...)`

## Safety and correctness
- Escape Dart strings correctly.
- Do not interpolate arbitrary values as raw Dart source.
- Use typed serializers for colors, EdgeInsets, alignment, enums, and assets.
- Add golden tests for representative documents.
