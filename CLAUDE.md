# Claude Code Instructions

You are implementing **Flutter UI Studio**, a visual-first Flutter interface designer. The product lets users create mobile UI screens using drag-and-drop and exports maintainable Flutter/Dart code.

## Start here
1. Read `AGENTS.md`.
2. Read `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, and the task assigned by the user.
3. Respect task scope and acceptance criteria.

## Product direction
- This is a visual Flutter UI builder, not an AI-first app generator.
- The canvas, widget tree, inspector, and reusable components are core.
- AI features are explicitly out of MVP unless a task says otherwise.
- The project document is the source of truth; UI components must not own hidden document state.

## Engineering rules
- TypeScript strict mode; avoid `any`. Use `unknown` and narrow it when needed.
- Use small, typed modules and clear feature boundaries.
- Validate imported, persisted, and user-edited project data with Zod.
- Keep editor model / state / rendering / Dart code generation separate.
- Use stable node IDs. Never use array indexes as persistent identities.
- Make mutations undoable through editor commands once history is implemented.
- Do not mutate project documents in-place outside the command/store layer.
- Keep components accessible: keyboard support, visible focus, semantic labels.
- Avoid giant components, premature abstraction, and unnecessary dependencies.
- Do not add a database, Redis, or cloud sync unless the current task requires it. The only server code is the GitHub integration (`src/server/github`, `src/app/api`), with no storage; keep any new server code small, validated with Zod, and free of secrets in responses.
- Never commit secrets or real credentials. Update `.env.example` for new env vars.

## UI quality
- Aim for a professional desktop editor: clear hierarchy, restrained color, consistent spacing, usable empty states.
- Do not use generic dashboard cards for the canvas/editor.
- Canvas should visually distinguish selection, hover, drop target, and device frame.
- Keep inspector controls contextual to the selected node.

## Required workflow
- Before editing, summarize the task and likely files in your internal plan.
- Inspect existing code before creating or replacing files.
- Implement the smallest complete solution for the task.
- Add or update tests for behavior.
- Run `pnpm lint`, `pnpm typecheck`, and relevant tests. If a command cannot run, state why.
- Update docs if behavior, schema, or architecture changes.
- Do not auto-commit. Report a concise commit message suggestion only.

## Final report
Include:
1. What was implemented
2. Main files changed
3. Tests/checks run and results
4. Known limitations or follow-up tasks
5. Suggested commit message
