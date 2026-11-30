# T021 — Performance and reliability

**Status:** done  
**Priority:** P2  
**Depends on:** T004, T006, T008, T010  
**Estimate:** large

## Objective
Keep editing responsive for medium and large widget trees.

## Scope
- Profile render/update paths.
- Memoize only measured expensive operations.
- Optimize selectors and tree rendering.
- Add stress fixture (e.g. 500 nodes) and basic performance measurement.
- Handle corrupted local data and storage quota errors.

## Acceptance criteria
- 500-node fixture remains usable without major interaction stalls (define measured threshold in implementation).
- Selection changes do not unnecessarily regenerate entire project code if code panel is closed.
- Autosave and errors are observable.
- Performance notes documented.

## Implemented
- Deterministic 500-node fixture and measured thresholds in `src/core/document/performance.test.ts`.
- Virtualized tree assertion in `src/features/widget-tree/performance.ui.test.tsx`.
- Selection identity test proving a closed code panel never regenerates Dart.
- Measurements and decisions in `docs/PERFORMANCE.md`.

## Claude Code prompt
Implement T021 after profiling. Do not add complexity without measurement. Preserve correctness and undo/redo semantics.
