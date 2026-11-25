# T001 — Project tooling and quality baseline

**Status:** done  
**Priority:** P0  
**Depends on:** none  
**Estimate:** small

## Objective
Make the repository a clean, repeatable Next.js + TypeScript development baseline.

## Scope
- Confirm package scripts and dependencies.
- Add ESLint/TypeScript/Vitest configuration as needed.
- Add a small test proving the test runner works.
- Ensure root page and layout build.
- Reconcile README stack with `package.json`:
  - Pin the Zod major (v4 recommended; v3 acceptable) before T002, and note the choice in `docs/ARCHITECTURE.md`.
  - `immer` is kept; it is allowed **inside** command implementations only (inputs are never mutated).
  - shadcn/ui is the UI primitive layer. Its dependencies (`clsx`, `tailwind-merge`, `class-variance-authority`, Radix packages) are added on demand by T003, not now.
- Replace the starter page copy so it points to `docs/ROADMAP.md` instead of a specific task.

## Out of scope
- Editor features, database, authentication, backend API.

## Acceptance criteria
- `pnpm install` succeeds.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` run.
- No secrets are committed.
- README commands match package scripts.

## Claude Code prompt
Read `CLAUDE.md`, `AGENTS.md`, and this task. Inspect the existing scaffold before changes. Complete T001 only. Add configuration and a minimal test where necessary. Run all acceptance checks, fix issues, and report results. Do not auto-commit.
