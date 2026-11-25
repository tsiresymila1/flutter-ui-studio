# T016 — Dart codegen core and serializers

**Status:** done  
**Priority:** P0 (vertical-slice checkpoint)  
**Depends on:** T002  
**Estimate:** large

## Objective
Generate deterministic Flutter Dart source for the supported widget subset.

## Scope
- Pure generator API.
- Typed serializers for strings, numbers, colors, EdgeInsets, enums, alignment, text styles.
- Widget generators for the tier-1 registry (Text, Container, Row, Column, Padding, SizedBox, Icon, Button). T012/T013 extend generators for tier-2 widgets and styling.
- Scaffold/SafeArea screen wrapper around `screen.root`.
- Own deterministic pretty-printer (there is no `dart_style` in the browser): fixed indentation, trailing commas, stable import order. Document its limits.
- Import collection and diagnostics (including Unsupported nodes).
- Golden fixtures.
- A script/CI-optional check that runs `flutter analyze` on the golden outputs when a Flutter SDK is available (skipped, with a message, otherwise).

## Acceptance criteria
- Same document always produces identical output.
- String escaping and numeric serialization are correct.
- Unsupported property/widget emits diagnostic.
- Generated source is readable and uses Flutter idioms.
- Golden tests cover nested layout and styling.

## Claude Code prompt
Implement T016 according to `docs/DART_CODEGEN.md`. Keep codegen independent of React and editor state. Do not generate raw Dart from unvalidated arbitrary strings.
