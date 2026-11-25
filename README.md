# Flutter UI Studio

A visual-first Flutter UI builder: design mobile screens with drag-and-drop, reusable components, responsive layout controls, and exportable Dart code.

> MVP implemented: visual editor, undo/redo, local persistence, JSON import/export and Dart export. Post-MVP tasks (assets, components, Flutter preview, performance) are listed in `docs/ROADMAP.md`.

## Product principles
- Visual editing is the primary workflow; AI is optional and secondary.
- A typed, serializable project document is the source of truth.
- Keep the editor model independent from React UI and Dart output.
- Prefer predictable Flutter layouts over pixel-only absolute positioning.
- Every completed task includes tests and updated documentation.

## Stack
- Next.js App Router + React + TypeScript
- Tailwind CSS + shadcn/ui
- Zustand for editor state
- Zod for runtime validation
- dnd-kit for drag-and-drop
- React Resizable Panels for editor panes
- Monaco for generated/custom Dart editing
- IndexedDB for local-first persistence in MVP

## Quick start

Use Node.js 20.9+ and pnpm. Next.js' official App Router installation guide documents the current create-next-app setup and system requirements: https://nextjs.org/docs/app/getting-started/installation

```bash
pnpm install
pnpm dev
```

Open http://localhost:3000.

## Project commands

```bash
pnpm dev       # local development
pnpm build     # production build
pnpm start     # production server
pnpm lint      # ESLint
pnpm typecheck # TypeScript check
pnpm test      # unit tests
```

## Work with Claude Code
1. Read `CLAUDE.md` and `AGENTS.md`.
2. Read `docs/ROADMAP.md` and choose the next unblocked task.
3. Read the full task file in `docs/tasks/` before coding.
4. Implement only the task scope; do not silently expand it.
5. Run relevant checks and report changed files, tests, limitations, and a suggested commit message.

## Documentation map
- `docs/PRODUCT.md` — product goals and boundaries
- `docs/ARCHITECTURE.md` — high-level architecture and boundaries
- `docs/EDITOR_MODEL.md` — project document and widget tree model
- `docs/EDITOR_UX.md` — editor layout and interaction behavior
- `docs/LAYOUT_ENGINE.md` — Flutter layout mapping
- `docs/DART_CODEGEN.md` — Dart generation rules
- `docs/QUALITY.md` — test and quality gates
- `docs/ROADMAP.md` — task execution order (follow it; task IDs are not the order) and dependencies
- `docs/USER_GUIDE.md` — how to use the editor
- `docs/RELEASE.md` — supported widgets, known limitations, release checklist
- `docs/DEPLOYMENT.md` — production build, Caddy, systemd
- `docs/tasks/` — implementation task specs and Claude prompts
