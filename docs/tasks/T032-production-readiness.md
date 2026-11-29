# T032 — Production readiness

**Status:** done  
**Priority:** P0/P1  
**Depends on:** all previous tasks  
**Estimate:** large

## Objective
Close the gap between the feature-rich editor and a production-ready tool: reliability, QA, offline data, generated app quality and developer workflow.

## Scope
- Schema migration for unversioned (v0) projects; future versions refuse cleanly.
- Local Dart analyser endpoint (`/api/analyze`, loopback only) + real markers in the Dart code panel.
- Golden Dart snapshots, export round-trip and seeded fuzz documents.
- Autosave existed; added an editor error boundary with recovery guidance.
- Layers virtualization for designs over 200 rows; reduced-motion support.
- Offline cache flow blocks (`cacheSet` / `cacheGet`) with `lib/shared/offline_cache.dart`.
- App-level error boundary, auth session helpers, flavors, one smoke test per generated screen.
- Project starters (blank, login, dashboard, product grid) and portable widget-library JSON import/export.
- CI runs `pnpm build` in addition to lint/typecheck/tests.

## Acceptance criteria
- Unversioned documents migrate to v1; invalid/future schema versions are rejected with a clear message.
- `flutter analyze` diagnostics appear as Monaco markers in the generated-code panel (localhost only).
- Golden snapshots and seeded fuzz round-trips pass.
- Starters and widget libraries round-trip and export without diagnostics.
- `typecheck`, `lint` and the full Vitest suite pass.

## Not included
Dart LSP completion and hover are wired both into the generated-code panel and into the function/custom-widget body editors. Body editors build a throwaway Dart project around the draft (props/params + project variables) and query the local analysis server with a small in-memory cache; the local prop-aware provider remains as an instant fallback.
