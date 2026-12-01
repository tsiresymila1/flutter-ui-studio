# T043 — Localization editor

**Status:** done
**Priority:** P1

## Scope
- `l10n` field on `ProjectDocument` (locales + entries with per-locale values).
- Codegen emits `app_<locale>.arb` for each configured locale, falling back to English.
- Left-dock "Localization" tab: manage locales, edit translated strings per key/locale, add keys.

## Acceptance criteria
- `l10n.test.ts` verifies ARB files per locale.
- `typecheck`, `lint`, full Vitest suite pass.
