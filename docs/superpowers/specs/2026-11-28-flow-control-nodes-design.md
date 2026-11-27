# Flow control and convenience nodes — short design

**Status:** approved (user: "oui" to approach A + For each + Set several variables + Debug log)

## Intent
The flow editor can only branch once (`if` → `then` / `else`) and cannot iterate over JSON rows. Users asked for `else if`, plus a few common conveniences. Everything must stay local-first, deterministic, and produce valid Dart with no new dependencies.

## Goals
- `else if / else` chains that emit real Dart `else if (...)`, not nested `else { if ... }`.
- `For each` over a JSON list variable, with the current item placed in another JSON variable.
- `Set several variables` as one node instead of a stack of Update nodes.
- `Debug log` for inspecting values while previewing.

## Non-goals
- Dynamic ports on `if` or a document-schema migration (approach B, rejected).
- New Flutter packages, network services, or API keys.
- Changing the meaning of existing nodes or existing documents.

## Constraints
- Every node kind appears in `NodeBody`, `Step`, `stepSchema`, `nodeBodySchema`, `portsOf`, `withBranches`, `bodyOf`, `stepsToFlow`, `flowStructure`, validation, codegen, `KIND_LABEL`, `KIND_ICON`, `KIND_GROUPS`, `NodeForm`, `nodeSummary`, `defaultBody`, and `state.ts` variable-use scanning where relevant.
- One link per port, one incoming link per node, no cycles (existing graph rules).
- JSON variables hold `Object?`; list items are read with `ref.read(listProvider)`.
- `schemaVersion` stays 1; all additions are optional fields / new node kinds.

## Approaches
- **A — chained `elseIf` node** (chosen). Additive, no schema migration, keeps existing flows valid. `if` keeps its ports; an `elseIf` node plugs into the `else` port and exposes `then` / `else` / `next`. Codegen detects an `elseIf` at the head of the `else` chain and emits `else if`.
- **B — `elseIf` list on `if` with dynamic ports** (rejected). Nicer in one node but changes the document schema, edges, validation, codegen and docs.

## Design
- **`elseIf`** — `ElseIfSpec = { condition: Condition }`; ports `then`, `else`, `next`. Steps carry `then` and optional `else`. Standalone `elseIf` codegens as plain `if`; validation checks the condition exactly like `if`.
- **`forEach`** — `ForEachSpec = { listVariableId, itemVariableId, indexVariableId?, max? }`; ports `body`, `next`. Reads the list as `(ref.read(listProvider) as List?) ?? const []`, caps at `FLOW_REPEAT_MAX`, writes the item (and optional index) into variables each turn, then runs `body`. List and item must be distinct JSON variables; index must be an int variable.
- **`setMany`** — `SetManySpec = { changes: { variableId, op: UpdateOp, value?: Operand }[] }`; ports `next`. Validation delegates to the same rules as `update`; codegen delegates each change to the existing `update` emitter, so there is one source of truth.
- **`log`** — `LogSpec = { message: Operand }`; ports `next`. Emits `debugPrint(...)` with `package:flutter/foundation.dart` added to the screen's imports; no new pubspec package.

## Open choices settled by the builder
- Palette group: Logic gains `elseIf`, `forEach`, `setMany`, `log`; Data keeps the existing `update` (no duplicate entry).
- `log` uses `debugPrint` rather than `print` so Flutter lint stays clean.
- `forEach` does not convert items to text: users chain `Get from JSON` to read fields out of the current item.
