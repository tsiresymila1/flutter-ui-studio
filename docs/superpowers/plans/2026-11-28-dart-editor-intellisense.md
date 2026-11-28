# Dart editor intellisense Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add prop-aware completion and structural diagnostics to the Dart body editors.

**Architecture:** Pure helper module + Monaco provider registration in `BodyEditor`; callers pass the names in scope.

**Tech Stack:** TypeScript, React, Monaco (`@monaco-editor/react`), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-28-dart-editor-intellisense-design.md`

## Global Constraints
- No new npm/pub package and no external service.
- Monaco arrives from a CDN; integration uses the `monaco` argument of `onMount`.
- Existing save-time validation (`functionBodyError`, `customPropError`) stays unchanged.

## Review Focus
- An unterminated string or nested block comment → marker at its opening line, no thrown exception.
- A `${...}` interpolation that is left open → marker, not a false "balanced" result.
- Completion provider of one editor must not leak into another editor (scope by model identity).
- Disposables must be released when the dialog closes.

---

### Task 1: pure helper module

**Files:** Create `src/features/code/dart-intellisense.ts`, `src/features/code/dart-intellisense.test.ts`

- [ ] **Step 1:** Failing tests — suggestions include passed props with their detail and the built-in snippets; markers point at the line/column of an unmatched `}`, an unterminated string, an unterminated comment and an open interpolation; valid bodies produce no markers.
- [ ] **Step 2:** Run `pnpm vitest run src/features/code/dart-intellisense.test.ts` → FAIL.
- [ ] **Step 3:** Implement `DartSuggestion`, `DartMarker`, `dartSuggestions(extra)`, `dartMarkers(source)`.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat(code): add Dart completion and structural marker helpers`.

### Task 2: wire Monaco into `BodyEditor`

**Files:** Modify `src/features/functions/FunctionEditorDialog.tsx`

- [ ] **Step 1:** Extend `BodyEditor` with `suggestions?: DartSuggestion[]`; on mount register a completion provider scoped to the editor's model, set markers from `dartMarkers`, subscribe to content changes, and dispose on unmount. Keep the plain-textarea offline fallback working.
- [ ] **Step 2:** Run typecheck and the existing UI tests for the dialogs.
- [ ] **Step 3:** Commit `feat(code): Monaco completion and diagnostics in Dart body editors`.

### Task 3: pass props and project names from both editors

**Files:** Modify `src/features/custom-widgets/CustomWidgetDialog.tsx`, `src/features/functions/FunctionEditorDialog.tsx`, docs

- [ ] **Step 1:** Build suggestions from custom-widget props, function parameters, project variables and functions; pass them to `BodyEditor`.
- [ ] **Step 2:** Add UI tests asserting the editors still work and typecheck/lint pass. Update `docs/USER_GUIDE.md` and `docs/EDITOR_UX.md`.
- [ ] **Step 3:** Commit `feat(code): complete props, parameters and project names in Dart editors`.

### Task 4: full verification

- [ ] **Step 1:** `pnpm -s typecheck && pnpm -s lint && pnpm -s test` → all pass.
- [ ] **Step 2:** Commit final adjustments and push.
