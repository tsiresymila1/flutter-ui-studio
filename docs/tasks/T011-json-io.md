# T011 — Project JSON import/export

**Status:** done  
**Priority:** P1  
**Depends on:** T002, T010  
**Estimate:** small

## Objective
Allow users to download and import a project document.

## Scope
- Export current project as `.flutter-ui-studio.json`.
- Import file with validation and schema migration.
- Show validation errors without replacing current project.
- Handle duplicate project name.

## Acceptance criteria
- Export/import roundtrip preserves document data.
- Invalid JSON and unsupported schema version produce helpful errors.
- Import does not overwrite current project without explicit confirmation.
- Tests cover roundtrip and invalid files.

## Claude Code prompt
Implement T011. Treat imported files as untrusted data and validate fully before adding them to local storage.
