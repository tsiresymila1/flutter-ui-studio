# T036 — Responsive layouts

**Status:** done
**Priority:** P1
**Depends on:** T013
**Estimate:** large

## Objective
Per-breakpoint visibility and prop overrides (FlutterFlow-style responsive design), on top of the conditional-value machinery.

## Scope
- `responsive` config on every widget: `hiddenOn` (visibility per breakpoint) + `tablet` / `desktop` prop overrides. The widget's own props are the mobile values.
- Breakpoints: mobile < 768, tablet 768-1023, desktop >= 1024 (`breakpointForWidth`).
- Codegen: `lib/shared/responsive.dart` (breakpoint helper), breakpoint ternaries merged at the exact overridden arguments (same machinery as conditional values), visibility composed with the widget's own `visibleWhen`.
- Canvas: renders the breakpoint of the active device (width-based), hides widgets and applies overrides.
- Inspector: "Responsive layout" section — visibility checkboxes per breakpoint, tablet/desktop override rows with the property's own control, add/remove, clear.

## Acceptance criteria
- Valid document with responsive config round-trips through `parseProject` / `serializeProject` (schema + parse + serialize covered).
- Generated Dart compiles with the real `flutter analyze` (`scripts/responsive-check.sh`).
- Canvas hides and re-values widgets per the active device breakpoint.
- `typecheck`, `lint`, full Vitest suite pass.

## Files
- `src/core/document/responsive.ts`, `schema.ts`, `types.ts`, `validate.ts`
- `src/core/commands/responsive-commands.ts`
- `src/core/codegen/responsive.ts` (+ `generate.ts` wiring, `responsive.test.ts`)
- `src/features/canvas/preview/render-node.tsx`, `Canvas.tsx`
- `src/features/inspector/ResponsiveSection.tsx`
