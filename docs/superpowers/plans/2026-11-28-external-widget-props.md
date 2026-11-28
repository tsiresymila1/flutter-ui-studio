# External-library widget props Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add `asset` and `select` custom-widget props and let a custom widget be the Scaffold bottom bar.

**Architecture:** Generic custom-widget mechanism, no per-package registry entries. Values stay primitives; codegen reuses the existing custom-widget constructor path and the scaffold chrome path.

**Tech Stack:** TypeScript, React, Zod, Vitest, generated Flutter/Dart.

**Spec:** `docs/superpowers/specs/2026-11-28-external-widget-props-design.md`

## Global Constraints
- `schemaVersion` stays 1; additions are optional.
- Existing documents stay valid.
- No new Flutter package is hard-coded; imports in a custom widget already add the package to pubspec.
- `asset` values are asset ids; `select` values are option values; `select.raw` emits a token matching `^[A-Za-z_$][A-Za-z0-9_$]*(?:\\.[A-Za-z_$][A-Za-z0-9_$]*)*$`.

## Review Focus
- A `select.raw` value that is not a Dart token → validation refuses it, no invalid Dart.
- A deleted or renamed asset used by an `asset` prop → diagnostic, not a crash.
- A custom widget deleted while used as a bottom bar → command refuses.
- `customBottomBar` together with `bottomNav` or `bottomAppBar` → schema refuses.
- An instance value that no longer fits a changed prop type → validation names the prop.

---

### Task 1: custom widget `asset` and `select` props

**Files:** Modify `src/core/document/custom-widgets.ts`, `src/core/codegen/generate.ts`, `src/core/codegen/custom-widgets.test.ts` (or `codegen.test.ts`), `docs/USER_GUIDE.md`

**Interfaces:** Produces `CustomWidgetProp.type` values `"asset" | "select"`, fields `options?`, `raw?`.

- [ ] **Step 1:** Failing tests — validator accepts asset/select props, rejects a default outside `options`, rejects a non-token `raw` value; export passes the asset path and the enum token; a missing asset produces a diagnostic.
- [ ] **Step 2:** Run the tests → FAIL.
- [ ] **Step 3:** Extend the model, validator, `customValueExpr` (asset path via `ctx.assetPaths`, select literal/raw), and asset-usage tracking.
- [ ] **Step 4:** Tests pass. Update `docs/USER_GUIDE.md`.
- [ ] **Step 5:** Commit `feat(custom-widgets): asset and enum props for package-backed widgets`.

### Task 2: inspector and definition editor for the new props

**Files:** Modify `src/features/custom-widgets/CustomWidgetDialog.tsx`, `src/features/custom-widgets/CustomWidgetInspector.tsx`, `src/features/custom-widgets/custom-widgets.ui.test.tsx`

- [ ] **Step 1:** Failing UI tests — the definition editor edits options and the raw flag; the instance inspector offers an asset picker and a choice select.
- [ ] **Step 2:** Run the UI tests → FAIL.
- [ ] **Step 3:** Add controls; reuse `ControlField` for instance values.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat(custom-widgets): edit asset and enum props in the inspector`.

### Task 3: custom widget as Scaffold bottom bar

**Files:** Modify `src/core/document/scaffold.ts`, `src/core/commands/*`, `src/core/codegen/generate.ts`, `src/features/canvas/preview/*`, scaffold UI, docs, tests

- [ ] **Step 1:** Failing tests — schema refuses a bar together with another bottom slot; export emits `bottomNavigationBar: MyBar(...)`; deleting a used widget is refused; safe insets reserve the bottom.
- [ ] **Step 2:** Run tests → FAIL.
- [ ] **Step 3:** Add `customBottomBar` schema, refine, codegen, canvas placeholder, chrome UI and deletion guard.
- [ ] **Step 4:** Tests pass; update docs.
- [ ] **Step 5:** Commit `feat(scaffold): allow a custom widget as the bottom bar`.

### Task 4: full verification

- [ ] **Step 1:** `pnpm -s typecheck && pnpm -s lint && pnpm -s test` → all pass.
- [ ] **Step 2:** Commit any final adjustments and push.
