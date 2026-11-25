# T019 — Keyboard accessibility and shortcuts

**Status:** done  
**Priority:** P2  
**Depends on:** T006, T008, T009  
**Estimate:** medium

## Objective
Make essential editor workflows accessible without mouse-only drag-and-drop.

## Scope
- Keyboard focus and selection in tree.
- Delete, duplicate, undo/redo shortcuts.
- Move node up/down and into/out of container via accessible commands.
- Tooltips and labels for icon buttons.

## Acceptance criteria
- Essential editing actions have keyboard alternatives.
- Shortcuts do not trigger while typing in text inputs/Monaco.
- Focus remains predictable after actions.
- Accessibility checks and manual keyboard walkthrough documented.

## Claude Code prompt
Implement T019. Avoid global shortcuts when an editable control has focus. Add tests for shortcut routing and update UX docs.
