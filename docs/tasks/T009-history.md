# T009 — Undo/redo history

**Status:** done  
**Priority:** P0  
**Depends on:** T003, T008 (wires the toolbar placeholders from T003)  
**Estimate:** medium

## Objective
Add reliable undo/redo for document edits.

## Scope
- Command history with undo/redo stacks or snapshot strategy appropriate for MVP.
- Keyboard shortcuts Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z.
- Toolbar state reflects availability.
- Coalesce rapid property edits where safe.

## Acceptance criteria
- Insert, delete, update, duplicate, and reorder can be undone/redone.
- Undo/redo never produces invalid document.
- New edit after undo clears redo history.
- Tests cover stack behavior and edit sequences.

## Claude Code prompt
Implement T009 using T008's command contracts. Prefer correctness and clear tests over premature optimization. Avoid history for transient UI state.
