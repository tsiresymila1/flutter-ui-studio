# T030 — Async state and AsyncBuilder

**Status:** done  
**Priority:** P1  
**Depends on:** T016, T021  
**Estimate:** large

## Objective
Give complete apps a loading/data/error pattern, and stop Polluting generated screens with dummy listeners.

## Scope
- Flow block `setAsync` (start/success/failure) writing a text phase, a JSON data variable and a text error variable.
- Widget `AsyncBuilder` with a state-variable picker control and spinner/data/error branches.
- Keep-alive listeners emitted only for screen variables that are actually used and not already watched by a widget.
- Tests, docs.

## Acceptance criteria
- The three phases export as state writes; `AsyncBuilder` exports a ternary with `CircularProgressIndicator`, error text and the data child.
- Unconfigured `AsyncBuilder` warns instead of failing the export.
- A variable bound to a widget generates `ref.watch` and no dummy `ref.listen`.
- `typecheck`, `lint` and the full Vitest suite pass.
