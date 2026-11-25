# T022 — Release documentation and deployment

**Status:** done  
**Priority:** P2  
**Depends on:** T001, T010, T011, T017, T020  
**Estimate:** medium

## Objective
Prepare the MVP for deployment and handoff.

## Scope
- Production build and deployment instructions for Caddy + Next.js.
- Environment/configuration documentation.
- User guide for create screen, drag/drop, inspector, save, export.
- Known limitations and supported widget list.
- Release checklist.

## Acceptance criteria
- Fresh checkout can be installed and run from README.
- Production build succeeds.
- Deployment docs include HTTPS, process management, and logs.
- No unnecessary server services are required for local-first MVP.

## Claude Code prompt
Complete T022. Verify docs against actual code, remove stale instructions, and report any unresolved release blockers. Do not deploy or change production without explicit authorization.
