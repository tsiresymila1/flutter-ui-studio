# Quality Strategy

## Test levels
- Unit: schema validation, defaults, tree utilities, commands, layout validation, Dart serializers.
- Component: inspector controls, widget tree selection, drag/drop insertion indicators.
- Integration: create screen -> add widgets -> edit props -> save/load -> code export.
- Golden/snapshot: deterministic codegen output and selected editor UI states.

## Required checks
- `pnpm lint`
- `pnpm typecheck`
- `pnpm test`
- `pnpm build` before release milestones

## Acceptance bar
- No silent data loss during import/export.
- All document edits go through validated mutation paths.
- No unhandled console errors in main editing flow.
- Keyboard alternatives exist for essential drag/drop actions.
- Tests cover regressions and task acceptance criteria.

## Current coverage (MVP)
- Unit: document schema/validation/round-trip, registry, tree utilities, commands, history (incl. coalescing and undo-validity), theme tokens, layout constraints/validator, Dart serializers/printer, insertion rules, shortcut routing, persistence contract (memory and IndexedDB via `fake-indexeddb`), project file import/export.
- Golden: `src/core/codegen/__golden__/` (reviewed Dart output). Update intentionally with `vitest -u` and review the diff.
- Component (jsdom): inspector controls/validation/undo sync, layer tree selection sync, keyboard navigation, hide/lock metadata.
- Manual (browser) checks performed: add via buttons, drag-and-drop into container and after a leaf, inspector edit + invalid draft + undo, persistence across reload, code panel with Monaco. Not covered by automation: real pointer drag, canvas pan/zoom gestures, narrow-viewport layout, `flutter analyze` of generated code.
