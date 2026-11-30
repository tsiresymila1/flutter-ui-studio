# Performance notes (T021)

Measurements come from `src/core/document/performance.test.ts` with a deterministic 500-node fixture (`src/core/document/stress.ts`). They were taken on the development machine; the test thresholds are deliberately loose (validate < 1000ms, codegen < 5000ms, insert < 400ms, lookup < 100ms) so CI catches order-of-magnitude regressions rather than machine jitter.

| Operation | 500 nodes | Threshold |
|---|---:|---:|
| Validate + JSON round-trip | ~15 ms | 1000 ms |
| Full Dart project generation | ~27 ms | 5000 ms |
| Insert one node via command | ~10 ms | 400 ms |
| Path lookup by node id | <1 ms | 100 ms |

## Decisions

- **No memoization was added.** Measured operations are already far below the interaction budget; adding caches would complicate history semantics for no measurable gain.
- **Widget tree virtualizes above 200 rows** (`src/features/widget-tree/WidgetTree.tsx`): only ~50 rows are mounted around the scroll position. `src/features/widget-tree/performance.ui.test.tsx` asserts that a 500-node tree renders fewer than 100 DOM rows.
- **Selecting a node does not touch the document.** `select()` only changes `selectedNodeId`; `history.present` keeps its identity. `useDartExport` is memoized on the document and mounted only while the code panel is open, so selection changes cannot regenerate Dart. Covered by `src/features/editor/selection-performance.test.ts`.
- **Commands preserve undo/redo semantics**; the stress fixture uses real commands rather than direct mutation.

## Reliability already in place

- IndexedDB errors, including `QuotaExceededError`, are wrapped in `StorageError` with an actionable message (`src/core/persistence/idb-storage.ts`).
- Autosave status and errors are surfaced in the toolbar (`SaveIndicator`) and editor store.
- Invalid or future schema versions are rejected and unversioned documents migrate cleanly (`src/core/document/validate.ts`).
