# Release Notes and Checklist (MVP)

## Supported widgets
| Widget | Notes |
|---|---|
| Text, Icon, Button | Icon uses a curated Material subset (see `src/core/document/icons.ts`); Button variants elevated/filled/outlined/text |
| Container, Padding, SizedBox, Center, Align | Container supports size, margin, padding, alignment, color, border, radius, shadows |
| Row, Column | main/cross axis, size, `spacing` |
| Stack, Positioned | `Positioned` only directly under `Stack` |
| Expanded, Flexible, Spacer | only directly under `Row`/`Column` |

Not yet implemented (parse as *Unsupported*, preserved on import/export, flagged in diagnostics): Image, ListView, GridView, SingleChildScrollView, TextField, Checkbox, Switch, Divider, IconButton, ComponentInstance.

## Verifying the generated Dart
`pnpm flutter:check` exports the showcase project, creates a throwaway Flutter app (needs the `flutter` SDK and network once for `go_router`), runs `flutter analyze` and a widget smoke test (renders, navigates, loads an `Image.asset`). Newer SDKs print `deprecated_member_use` infos for `package:flutter/material.dart`; only errors/warnings fail the check.

## Performance and accessibility checks
- `src/core/perf.bench.test.ts` runs every document-wide pass on a 3000-node tree (validate, layout, codegen, parse, commands) with generous bounds; they take a few ms. The Layers rows are memoized, so hovering or selecting re-renders only the affected rows (about 8 ms per hover on 1800 rows in jsdom, ~75x faster than before).
- `src/features/editor/a11y.test.tsx` renders every panel (and the inspector for 14 widget types) and fails if a control has no accessible name.

## Known limitations
- **Canvas is an approximation.** It follows a simplified Flutter constraint model (`src/core/layout`), not Flutter itself; generated code is the authority. Known gaps: icons are Lucide stand-ins, fonts are Roboto/system, `Text` wrapping/metrics differ slightly, Material button visuals are approximate, loose `Flexible` uses a simplified sizing rule.
- Desktop only (>= 1280px recommended). Below ~1100px the inspector/library start collapsed; this was implemented but not verified in a real narrow viewport.
- Drag-and-drop covers library → canvas/Layers, moving widgets on the canvas and in Layers, and component → canvas. Keyboard-only users reorder with Move up/down or Alt+arrow. Only verified with simulated pointer events, not a real mouse/touch device.
- Interactions are limited to `onPressed`/`onChanged`/`onSubmitted` actions (navigate, back, call a named function; stubs are generated). No state, no arguments to functions, no actions on arbitrary widgets (Container/Text), no action parameters on components.
- Monaco loads from a CDN; offline, the code panel falls back to a plain read-only `<pre>` after ~6 s.
- Single-user, single-browser storage. Clearing site data deletes projects; export JSON for backups.
- The DartPad preview needs the editor served by a single Node process (`next start` / Docker): the archive DartPad downloads is kept in memory by `/api/preview`, which does not work on multi-instance serverless hosts, and DartPad must be able to reach the editor URL (a `localhost` editor works from your own browser).
- Not built: SVG images, slots inside variants, a preview that needs no internet (the DartPad preview does), automated tests on a real mouse/touch device.

## Release checklist
- [ ] `pnpm install --frozen-lockfile`
- [ ] `pnpm lint && pnpm typecheck && pnpm test`
- [ ] `pnpm build`
- [ ] Manual smoke: new project → add Column + 3 children → edit props → undo/redo → reload (restored) → export Dart → import exported JSON
- [ ] Generated Dart analyzed with `flutter analyze` on at least the golden fixtures in `src/core/codegen/__golden__/` (not automated; needs a Flutter SDK)
- [ ] HTTPS, process manager and logs configured per `docs/DEPLOYMENT.md`
- [ ] No secrets committed; `.env.example` still accurate (no variables required)
