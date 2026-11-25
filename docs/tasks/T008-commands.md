# T008 — Document commands: insert, update, delete, duplicate, reorder

**Status:** done  
**Priority:** P0 (UI tasks T005–T007 depend on it)  
**Depends on:** T002  
**Estimate:** large

## Objective
Centralize all document mutations in pure, testable commands.

## Scope
- Insert node, update props, update editor metadata, delete node, duplicate subtree, reorder/move node.
- Validate parent/child constraints.
- Return new immutable document and command metadata.
- Add selectors for node, parent, path, and screen.
- Every command returns an inverse or enough metadata for T009 to undo it (design the contract for history now; implement the history in T009).
- `immer` may be used inside implementations; callers must never see mutation of inputs.
- Commands uphold all `docs/EDITOR_MODEL.md` tree invariants (arity, allowed parents, unique IDs, token/asset references), so a command can never produce an invalid document.

## Acceptance criteria
- Commands do not mutate input document.
- Duplicate creates new IDs recursively.
- Move/reorder prevents cycles and invalid parent placements.
- Deleting root is prohibited or handled by a defined screen reset action.
- Tests cover success and invalid operations.

## Claude Code prompt
Implement T008 as framework-independent pure functions. Refactor earlier UI to use commands if needed, but keep changes scoped to mutation pathways. Document command contracts.
