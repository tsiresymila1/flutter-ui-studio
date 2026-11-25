# T005 — Widget library and drag/drop insertion

**Status:** done  
**Priority:** P0  
**Depends on:** T002, T003, T004, T008  
**Estimate:** large

## Objective
Allow users to drag widgets from the library and insert them into valid locations on the canvas.

## Scope
- Searchable categorized widget library.
- Drag widget definition to canvas.
- Drop target / insertion marker feedback.
- Insert default node through a document command.
- Validate allowed parent-child relationships.

## Acceptance criteria
- A widget can be dragged and dropped into a supported container.
- Invalid drop targets are rejected with visible feedback.
- New node gets a stable unique ID and valid defaults.
- Selection moves to newly inserted node.
- Keyboard/tree insertion alternative is available.
- Tests cover insertion command and invalid parent rules.

## Claude Code prompt
Implement T005. Use dnd-kit and keep drag payloads typed. All document changes must pass through the T008 command layer (do not create ad-hoc mutation code). Ensure clear drop indicators and accessible alternatives.
