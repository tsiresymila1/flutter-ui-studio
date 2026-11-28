# T025 — Nullable props, parameters and returns

**Status:** done  
**Priority:** P2  
**Depends on:** T015, T016, T022  
**Estimate:** medium

## Objective
Let custom-widget props and declared function parameters/returns be nullable, with `null` as a real document value.

## Scope
- `nullable` on props, params and returns; `null` in prop instance values, bottom-bar values and call-action args.
- Dart type `T?`, constructor default `null`, `null` emitted at call sites; validator refuses null for non-nullable targets.
- Inspector controls and docs.

## Acceptance criteria
- A nullable prop exports as `String?` / `VoidCallback?` with a `null` button on the instance.
- A nullable function parameter/return exports with `?`, and a call can pass a literal `null`.
- `null` is never swallowed by a `??` fallback in codegen.
- `typecheck`, `lint` and the full Vitest suite pass.
