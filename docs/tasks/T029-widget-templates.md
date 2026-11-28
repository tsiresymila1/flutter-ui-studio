# T029 — External widget templates

**Status:** done  
**Priority:** P2  
**Depends on:** T022, T025  
**Estimate:** medium

## Objective
One-click installation of ready-made custom widgets backed by third-party packages.

## Scope
- `widget-templates.ts`: AudioPlayer (audioplayers), Image carousel (carousel_slider), custom bottom bar (Material).
- Components panel → Templates list, installs a normal editable custom widget with imports, props and Dart body.
- Codegen and UI tests, user guide.

## Acceptance criteria
- Installing a template creates a custom widget with the right name, props and package imports.
- The export contains the package imports and the widget bodies; no codegen errors.
- Templates remain editable like any custom widget.
- `typecheck`, `lint` and the full Vitest suite pass.
