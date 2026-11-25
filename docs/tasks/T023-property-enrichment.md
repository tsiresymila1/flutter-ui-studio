# T023 — Widget property enrichment and new widgets

**Status:** done  
**Priority:** P1  
**Depends on:** T012, T013, T016

## Objective
Cover the commonly used parts of each Flutter widget's constructor, and add the missing everyday widgets.

## Scope
- Richer props on existing widgets (see "Property enrichment" in `docs/EDITOR_MODEL.md`), including Flutter's own constructor assertions as Zod refinements.
- New widgets: Divider, IconButton, TextField, Checkbox, Switch, Card, Opacity, AspectRatio, Wrap, ListView, SingleChildScrollView, GridView.
- Inspector: generic `object`, `list` and `radius` controls (borders, gradients, shadows, per-corner radii).
- Canvas rendering, layout constraints/diagnostics and Dart codegen for every addition; golden fixtures (`__golden__/showcase_*`).

## Not covered
`Image` (T014), Radio/Slider/ListTile, per-side borders, radial/sweep gradients, `Row`/`Column` `verticalDirection`/`textBaseline`.
