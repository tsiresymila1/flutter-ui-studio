# T006 — Widget tree and selection synchronization

**Status:** done  
**Priority:** P0  
**Depends on:** T002, T003, T004, T008  
**Estimate:** medium

## Objective
Build the hierarchical layers panel and synchronize selection with canvas.

## Scope
- Render screen root and nested nodes.
- Expand/collapse branches.
- Select node from tree and focus it on canvas.
- Reflect canvas selection in tree.
- Rename, hide, and lock layer metadata (where supported).

## Acceptance criteria
- Canvas and tree always share selected node ID.
- Tree order matches document child order.
- Stable keys use node IDs.
- Hidden/locked state is editor metadata only.
- Basic keyboard navigation and accessible labels.

## Claude Code prompt
Implement T006 without duplicating document state. Use a shared editor selection store and document selectors. Add tests for tree utilities and selection synchronization.
