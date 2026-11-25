# T017 — Code panel, diagnostics, and Dart export

**Status:** done  
**Priority:** P1  
**Depends on:** T016, T003  
**Estimate:** medium

## Objective
Expose generated Dart in the editor and allow export.

## Scope
- Bottom code panel with Monaco read-only view by default.
- Diagnostics list linked to affected widget when possible.
- Copy code and download `.dart` files.
- Export manifest and package requirements.

## Acceptance criteria
- Code updates when document changes.
- Copy/download actions work.
- Diagnostics are visible and not hidden behind code.
- Code panel can collapse and resize.
- Tests cover export filename and output mapping.

## Claude Code prompt
Implement T017 using T016 generator. Keep generated code read-only in MVP; custom code editing and roundtrip parsing are separate future features.
