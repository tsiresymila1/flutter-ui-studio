# Flow control and convenience nodes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `elseIf`, `forEach`, `setMany` and `log` flow nodes with validation, Dart export and editor UI.

**Architecture:** Approach A — a chained `elseIf` node; no schema migration and no dynamic ports. All four nodes reuse the existing graph rules (`portsOf` / `withBranches` / `bodyOf`) and the existing codegen helpers for conditions, operands and updates.

**Tech Stack:** TypeScript, React, Zod, Riverpod + Flutter Dart output, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-28-flow-control-nodes-design.md`

## Global Constraints
- `schemaVersion` stays 1; additions are optional fields and new node kinds only.
- No new Flutter package or external service.
- One link per port, one incoming link per node, no cycles.
- Limits from `flow-model.ts`: `FLOW_STEP_LIMIT = 100`, `FLOW_EDGE_LIMIT = 200`, `FLOW_REPEAT_MAX = 1000`.
- Every node kind must be handled in the model, validation, codegen, palette and inspector.
- Documentation updated in `docs/EDITOR_MODEL.md`.

## Review Focus
- `elseIf` linked somewhere other than an `else` port → still emits valid Dart as a plain `if`.
- `forEach` whose list and item are the same variable → validation refuses it (the loop would overwrite its own input).
- `setMany` with an empty change list → no-op, no diagnostic, no invalid Dart.
- Variables that do not exist or have the wrong type → validation names the variable and the expected type.
- Deleting a variable used by one of the new nodes → the variable cannot be deleted (state.ts usage scan).

---

### Task 1: `elseIf` — model, validation, codegen

**Files:** Modify `src/core/document/flow-model.ts`, `src/core/document/flows.ts`, `src/core/document/flow-graph.ts`, `src/core/codegen/generate.ts`, `src/core/codegen/flows.test.ts`, `docs/EDITOR_MODEL.md`

**Interfaces:**
- Produces: `ElseIfSpec`, `elseIf` in `Step`, `NodeBody`, `portsOf`, `defaultBody`; `flowSteps` accepts `elseIf`.

- [ ] **Step 1: Write failing tests** in `src/core/codegen/flows.test.ts`: an `if` with an `elseIf` step emits `else if (...)` Dart; a standalone `elseIf` emits `if (...)`; `flowErrors` accepts a valid else-if chain and rejects a bad condition.
- [ ] **Step 2:** Run `pnpm vitest run src/core/codegen/flows.test.ts` → FAIL (unknown node type).
- [ ] **Step 3:** Add the model/validation/graph/codegen support. In `generate.ts`, extract a recursive condition-chain emitter used by `if` and `elseIf` so an `elseIf` at the head of `else` becomes `else if`.
- [ ] **Step 4:** Run the test → PASS. Update `docs/EDITOR_MODEL.md` flow section.
- [ ] **Step 5:** Commit `feat(flows): add chained else-if node with Dart export`.

### Task 2: `forEach` — model, validation, codegen

**Files:** Modify same core files, `src/core/document/state.ts`, `src/core/codegen/flows.test.ts`

**Interfaces:**
- Produces: `ForEachSpec`, `forEach` step with `body`, ports `body` / `next`, `flowSteps` emits a bounded `for` loop with per-iteration variable writes.

- [ ] **Step 1:** Write failing tests: list variable read, item and index written each turn, body runs, cap at 1000, validation rejects identical list/item ids, non-JSON variables, non-int index, and missing variables; state usage scan counts list/item/index.
- [ ] **Step 2:** Run the test file → FAIL.
- [ ] **Step 3:** Implement model, validation, graph conversion and codegen.
- [ ] **Step 4:** Run tests → PASS.
- [ ] **Step 5:** Commit `feat(flows): add for-each node over a JSON list`.

### Task 3: `setMany` and `log`

**Files:** Modify same core files, `src/core/codegen/flows.test.ts`

**Interfaces:**
- Produces: `SetManySpec`, `LogSpec`, `setMany` (ports `next`) and `log` (ports `next`).

- [ ] **Step 1:** Write failing tests: several updates in one node, empty change list is a no-op, invalid change reports the variable and type; `log` emits `debugPrint` and adds the foundation import.
- [ ] **Step 2:** Run tests → FAIL.
- [ ] **Step 3:** Implement. `setMany` delegates validation and codegen to the existing `update` rules; `log` uses `debugPrint`.
- [ ] **Step 4:** Run tests → PASS.
- [ ] **Step 5:** Commit `feat(flows): add bulk update and debug log nodes`.

### Task 4: Editor UI

**Files:** Modify `src/features/flows/NodeForm.tsx`, `src/features/flows/nodes.tsx`, `src/features/flows/FlowEditor.tsx`, `src/features/editor/flow.ui.test.tsx`, `docs/EDITOR_UX.md`

**Interfaces:**
- Consumes: the four new `NodeBody` kinds and `defaultBody` entries from tasks 1–3.

- [ ] **Step 1:** Write failing UI tests: every new body renders named controls; else-if form edits a condition; for-each form picks list/item/index variables; set-many form adds and removes changes; palette shows the new nodes in Logic.
- [ ] **Step 2:** Run `pnpm vitest run src/features/editor/flow.ui.test.tsx` → FAIL.
- [ ] **Step 3:** Add labels, icons, palette group entries, `defaultBody` prerequisites, summaries and inspector forms.
- [ ] **Step 4:** Run tests → PASS. Update `docs/EDITOR_UX.md`.
- [ ] **Step 5:** Commit `feat(flows): expose new flow nodes in the palette and inspector`.

### Task 5: Full verification

- [ ] **Step 1:** `pnpm -s typecheck && pnpm -s lint && pnpm -s test` → all pass.
- [ ] **Step 2:** Commit any final doc/test adjustments and push.
