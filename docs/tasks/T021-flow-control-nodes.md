# T021 — Flow control and convenience nodes

**Status:** done  
**Priority:** P2  
**Depends on:** T002, T008, T016  
**Estimate:** medium

## Objective
Let users build multi-branch conditions and iterate over JSON data, and add two small convenience blocks. Follows `docs/superpowers/specs/2026-11-28-flow-control-nodes-design.md`.

## Scope
- `elseIf` node chained from an `if`'s `else` port; clean `else if` Dart output.
- `forEach` node over a JSON list variable with item/index variables.
- `setMany` node (several variable updates) and `log` node (`debugPrint`).
- Palette, inspector forms, validation, codegen, docs, tests.

## Acceptance criteria
- All four nodes appear in the palette with icons, labels, summaries and settings forms.
- `if → elseIf → else` exports as `if / else if / else`, not nested blocks.
- `forEach` respects the 1000-iteration cap and refuses unsafe variable choices.
- No existing flow or document schema changes; `schemaVersion` stays 1.
- `typecheck`, `lint` and the full Vitest suite pass.
- `docs/EDITOR_MODEL.md` and `docs/EDITOR_UX.md` describe the new nodes.
