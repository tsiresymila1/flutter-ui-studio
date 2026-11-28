# T026 — ListView / GridView builder mode

**Status:** done  
**Priority:** P3  
**Depends on:** T004, T016  
**Estimate:** small

## Objective
Make the existing builder mode discoverable and verified. Setting a DataSet on a ListView/GridView already exports `ListView.builder` / `GridView.builder`; the inspector label and user guide now say so explicitly.

## Scope
- Rename the property to **Builder data**, clarify the widget descriptions and the dataset hint.
- Codegen tests for sample-row builders, JSON-variable-driven builders and the plain fallback.

## Acceptance criteria
- `ListView.builder` / `GridView.builder` appear in the export when builder data is set.
- A JSON source produces `Consumer` + `jsonRows` and rebuilds on variable changes.
- No builder data keeps a plain `ListView` / `GridView.count`.
- `typecheck`, `lint` and the full Vitest suite pass.
