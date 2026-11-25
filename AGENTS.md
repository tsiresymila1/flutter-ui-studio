# Repository Agent Guide

## Mission
Build a reliable, polished visual editor for Flutter mobile interfaces. Optimize for predictable editing and clean Dart output.

## Required context
- Product: `docs/PRODUCT.md`
- Architecture: `docs/ARCHITECTURE.md`
- Project schema: `docs/EDITOR_MODEL.md`
- UX behavior: `docs/EDITOR_UX.md`
- Task order: `docs/ROADMAP.md`

## Work rules
- Work from a specific task file in `docs/tasks/`.
- Do not mark a task complete until all acceptance criteria are met.
- If task instructions conflict with architecture docs, stop and explain the conflict; do not invent a new architecture.
- If the task reveals a necessary schema change, update schema docs and migration/versioning notes.
- Keep features local-first for MVP.
- Do not add external services or API keys for MVP.

## Code boundaries
- `src/features/editor/`: editor shell and feature UI
- `src/features/canvas/`: canvas rendering and interaction
- `src/features/widget-tree/`: hierarchical tree
- `src/features/inspector/`: property panels
- `src/features/assets/`: asset browser
- `src/features/components/`: reusable components
- `src/features/code/`: Dart view and codegen integration
- `src/core/document/`: document types, validation, migrations
- `src/core/commands/`: document mutation commands and history
- `src/core/codegen/`: deterministic Dart generation
- `src/core/persistence/`: local persistence adapters
- `src/shared/`: reusable UI and utilities

## Definition of done
- Acceptance criteria checked
- TypeScript types are correct
- Tests added for non-trivial behavior
- Lint/typecheck pass (or failure explained)
- No unrelated changes
- Documentation updated when needed
