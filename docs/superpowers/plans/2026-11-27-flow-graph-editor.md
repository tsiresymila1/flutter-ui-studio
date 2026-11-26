# Flow graph editor (n8n-style) — plan

> Native execution, no subagents. Supersedes the card-list editor of `2026-11-27-action-flows-design.md` (data semantics stay).

**Goal:** edit a flow as a node graph (nodes, ports, links, positions), with merges and loops, using only Radix selects; export unchanged Dart semantics.

**Architecture:** `FlowAction` is stored as a graph (`nodes` with position + one step body each, `edges` port→node, start node). `flowToSteps(flow)` turns it into the existing structured `Step[]` (validation + codegen keep working); `stepsToFlow` migrates legacy `steps` flows (auto layout). Graph rules: one link per port, one incoming link per node, no cycles, unreachable nodes ignored. New step kinds `repeat` (count) and `while` (condition, capped at 1000 iterations). Merge = the `next` port of `if`/`repeat`/`while`/`call`.

**Tech:** `@xyflow/react` (canvas), Radix Select/Popover (no native select), full-screen overlay (not a top-layer `<dialog>`).

## Constraints
- `schemaVersion` 1; legacy `{type:"flow", steps}` still parses (normalized to graph).
- Nodes ≤ 100, edges ≤ 200. Ports: `next` (all but `terminate`), `then`/`else` (if), `body` (repeat, while), `error` (call with await).
- Loop cap: `while` stops after 1000 iterations; `repeat` count ≤ 1000 enforced at run time with `.clamp`.

## Tasks
1. Model: graph types/schema, `flowToSteps`, `stepsToFlow`, graph ops (`connect`, `disconnect`, `addNode`, `removeNode` with heal, `moveNode`), `repeat`/`while` steps + validation; tests.
2. Integrate: every `flow.steps` consumer goes through `flowToSteps` (validate, codegen, deleteScreen prune, scans); legacy normalisation in schema; tests.
3. Codegen for `repeat`/`while`; tests + real Flutter check.
4. Editor: full-screen React Flow canvas, custom nodes/handles, "+" menus, palette, node form panel with Radix selects, undo-friendly commits; tests (graph ops, form, a11y).
5. Docs, browser check, commit.
