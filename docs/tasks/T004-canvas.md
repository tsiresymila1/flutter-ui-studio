# T004 — Canvas viewport and device frame

**Status:** done  
**Priority:** P0  
**Depends on:** T002, T003  
**Estimate:** medium

## Objective
Render the selected screen document inside an interactive canvas viewport.

## Scope
- Canvas background/grid and centered device frame.
- Device presets (initially common phone portrait sizes).
- Zoom in/out, fit-to-screen, pan with modifier/middle mouse.
- Render supported nodes recursively using a preview renderer.
- Show selected node outline and hover state.

## Acceptance criteria
- Canvas preview derives entirely from the project document.
- Changing device preset changes frame dimensions.
- Zoom is bounded and fit-to-screen works.
- Canvas does not mutate document directly.
- Unsupported nodes show an informative placeholder.

## Claude Code prompt
Implement T004 and add a minimal preview renderer for current registry nodes. Keep renderer separate from editor controls and Dart codegen. No drag/drop in this task.
