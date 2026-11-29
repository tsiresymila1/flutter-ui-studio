# T033 — G-Spend stress test and capability manifest

**Status:** done  
**Priority:** P2  
**Depends on:** all previous tasks  
**Estimate:** medium

## Objective
Prove the tool end-to-end with a real application and publish a machine-readable feature inventory.

## Scope
- `docs/features.json` generated from the registries (widgets, flow blocks, types, protocols, templates, starters, codegen).
- `fl_chart` line-chart template.
- `gspend` starter: five screens, four Dart functions, persistent app state, categories, JSON-bound transactions list, chart custom widget and navigation.
- `scripts/gspend-check.sh`: exports the starter and runs `flutter analyze` + `flutter test`.
- Fixed two real codegen defects found by the stress test: state imports for variables used only by newer flow blocks, and unnecessary `dart:convert` / `http` imports in generated files.

## Acceptance criteria
- G-Spend parses, generates with zero errors, and the exported Flutter project passes `flutter test` (only SDK deprecation infos remain in `flutter analyze`).
- `docs/features.json` lists the chart template and the G-Spend starter.
- `typecheck`, `lint`, full Vitest suite pass.
