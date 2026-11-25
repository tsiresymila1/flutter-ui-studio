# T010 — Local project persistence

**Status:** done  
**Priority:** P1  
**Depends on:** T002, T008  
**Estimate:** medium

## Objective
Persist projects locally in IndexedDB and restore them safely.

## Scope
- IndexedDB adapter using idb.
- Create, list, rename, open, save, delete project.
- Autosave with debounce and visible save status.
- Validate and migrate loaded document.

## Acceptance criteria
- Refresh restores saved project.
- Save errors are visible and do not falsely report success.
- Project metadata and document are saved atomically where possible.
- Tests cover adapter contract with mocked IndexedDB.
- No cloud account/backend required.

## Claude Code prompt
Implement T010 local-first persistence. Keep storage interface abstract so cloud sync can be added later. Do not add database or API server.
