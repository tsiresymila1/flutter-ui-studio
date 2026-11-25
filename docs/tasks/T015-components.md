# T015 — Reusable components and variants

**Status:** done (parameters only; no variants or child slots)  
**Priority:** P2 (post-MVP)  
**Depends on:** T008, T013, T016  
**Estimate:** large

## Objective
Allow a selected widget subtree to become a reusable component with instances.

## Scope
- Create component from selection.
- Component definition stores subtree and exposed properties.
- Component instance references component ID and overrides.
- Components panel supports insert and rename.
- Prevent circular component references.
- Implements behavior only: `ComponentDefinition`, `ComponentInstance`, and `exposedProps` are already in schema v1 (`docs/EDITOR_MODEL.md`); no breaking schema change is expected.

## Acceptance criteria
- Editing component definition updates all instances in preview.
- Instance overrides are explicit and validated.
- Export generates reusable Dart widget class.
- Tests cover component resolution and circular reference prevention.

## Claude Code prompt
Implement T015 with a clear distinction between component definition and instance. Avoid copy-pasting component children into each instance in the document.
