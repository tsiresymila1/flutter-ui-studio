# T003 — Professional editor workspace shell

**Status:** done  
**Priority:** P0  
**Depends on:** T001, T002  
**Estimate:** medium

## Objective
Create the polished desktop editor layout with resizable panels and a coherent visual system.

## Scope
- Top toolbar with project title, undo/redo placeholders, device selector, zoom, preview/export actions.
- Left dock with Widgets, Screens, Layers, Assets, Components tabs.
- Center canvas area with empty state.
- Right inspector with contextual empty state.
- Collapsible bottom code/diagnostics panel.
- Use accessible buttons, tooltips, and panel resizing.

## Acceptance criteria
- Layout works at 1280px and 1440px desktop widths.
- Panels resize and can collapse/reopen.
- No fake functionality: disabled actions are clearly disabled or marked coming soon.
- Components are split into maintainable feature modules.
- Basic responsive fallback below desktop width.

## Claude Code prompt
Build the editor shell according to `docs/EDITOR_UX.md`. Prioritize a high-quality, Figma-like editor workspace, not a generic admin dashboard. Use existing shared UI dependencies where available. Do not implement drag/drop or document mutations yet.
