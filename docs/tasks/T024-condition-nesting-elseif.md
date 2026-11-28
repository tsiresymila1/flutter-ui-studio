# T024 — Nested conditions and visibility else-if

**Status:** done  
**Priority:** P2  
**Depends on:** T007, T016  
**Estimate:** medium

## Objective
Allow `and`/`or` groups to be edited recursively and add else-if branches to visibility conditions. Follows `docs/superpowers/specs/2026-11-28-condition-else-and-nesting-design.md`.

## Scope
- `Visibility.elseIf` (≤ 8) shared by widgets and screen chrome, with `visibilityHolds`.
- Codegen, canvas preview and scaffold preview use the same evaluator.
- Recursive `ConditionEditor` (compare / not / nested and-or, depth ≤ 3).
- `ConditionPanel` else-if rows with add/remove; docs and tests.

## Acceptance criteria
- Nested groups are editable everywhere conditions are edited (flows, visibility, property rules).
- A visibility else-if chain exports as `when || elseIf…`, and the canvas reflects it.
- Removing the last else-if leaves no empty array in the document.
- `typecheck`, `lint` and the full Vitest suite pass.
