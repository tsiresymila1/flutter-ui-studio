# T023 — Dart editor analysis and completion

**Status:** done  
**Priority:** P2  
**Depends on:** T008, T016  
**Estimate:** medium

## Objective
Give the Dart body editors prop-aware completion and inline structural diagnostics. Follows `docs/superpowers/specs/2026-11-28-dart-editor-intellisense-design.md`.

## Scope
- Pure helpers for suggestions and positioned structural markers.
- Monaco completion provider and markers scoped to each editor's model, disposed on close.
- Props / parameters / project names passed from both editors.
- Docs and tests.

## Acceptance criteria
- Typing a prop or parameter name in a Dart body offers it with its Dart type.
- Unbalanced delimiters, strings and comments are marked at their position.
- Providers and subscriptions are disposed when the editor closes.
- No new package or external service; textarea fallback still works.
- `typecheck`, `lint` and the full Vitest suite pass.
