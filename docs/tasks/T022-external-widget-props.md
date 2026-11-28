# T022 — Props and placement for external-library widgets

**Status:** done  
**Priority:** P2  
**Depends on:** T015, T016  
**Estimate:** medium

## Objective
Make the generic custom-widget path practical for packages such as audio players, video players and carousels, and allow a custom widget as the screen's bottom bar. Follows `docs/superpowers/specs/2026-11-28-external-widget-props-design.md`.

## Scope
- `asset`, `select` (with optional raw Dart token) and `action` (`VoidCallback`) custom-widget props, with definition editor and inspector controls.
- `customBottomBar` scaffold part with value editing, codegen, canvas placeholder and deletion guard.
- Docs and tests.

## Acceptance criteria
- A custom widget can take an imported asset, a package enum value and a flow callback without writing Dart glue.
- Generated Dart references the asset path / enum token and declares the package through the widget's imports.
- A custom widget can replace the bottom navigation bar; it cannot coexist with another bottom slot.
- Deleting a custom widget used as a bar is refused.
- `typecheck`, `lint` and the full Vitest suite pass.
