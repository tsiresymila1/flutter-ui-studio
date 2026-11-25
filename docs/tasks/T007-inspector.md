# T007 — Inspector and property editing

**Status:** done  
**Priority:** P0  
**Depends on:** T002, T003, T006, T008  
**Estimate:** large

## Objective
Edit selected widget properties through contextual controls.

## Scope
- Property descriptors from widget registry.
- Typed controls for text, number, enum, boolean, color, dimensions, spacing.
- Property groups: Layout, Size, Style, Text, Behavior.
- Draft input validation and commit on change/blur.
- Update canvas immediately after valid document change.

## Acceptance criteria
- Inspector shows properties for selected widget only.
- Property change updates project document and canvas.
- Invalid draft cannot corrupt document.
- Widget without selection displays helpful empty state.
- Unit/component tests cover property updates and validation.

## Claude Code prompt
Implement T007 using registry descriptors; avoid hard-coded giant switch statements in the inspector. Route all updates through typed document commands. Add tests and document supported properties.
