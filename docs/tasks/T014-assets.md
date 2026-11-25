# T014 — Assets and image handling

**Status:** todo  
**Priority:** P2 (post-MVP)  
**Depends on:** T010, T012, T017  
**Estimate:** medium

## Objective
Manage image assets for UI composition and Dart export.

## Scope
- Import local image files and store them in IndexedDB (or documented browser-safe blob storage).
- Asset panel with preview, rename, delete.
- Image widget can reference asset ID and fit mode.
- Export assets into a predictable folder and generate references.

## Acceptance criteria
- Asset survives reload.
- Image node references asset by stable ID.
- Missing asset displays placeholder and export diagnostic.
- Export includes manifest and asset files.
- Tests cover reference resolution and missing asset behavior.

## Claude Code prompt
Implement T014 with local asset storage and clear limits. Do not upload assets to a server in this task.
