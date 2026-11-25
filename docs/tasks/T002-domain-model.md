# T002 — Domain model, widget registry, and sample document

**Status:** done  
**Priority:** P0  
**Depends on:** T001  
**Estimate:** medium

## Objective
Implement the versioned editor document model and a typed registry for the tier-1 widgets, exactly as specified in `docs/EDITOR_MODEL.md`.

## Scope
- Zod schemas (`.strict()` props) and inferred TypeScript types for ProjectDocument, ScreenDocument, ThemeDefinition, AssetDefinition, ComponentDefinition (empty/reserved), shared value types (Dimension, EdgeInsets, ColorValue, Alignment, TextStyleProps, BoxDecoration).
- `WidgetNode` as a discriminated union on `type`, with props inferred from per-widget schemas. No `Record<string, unknown>` props in application code.
- Widget registry: display name, category, props schema, default props factory, child rule (`none`/`single`/`multi`), allowed parents, inspector property descriptors, codegen key.
- Tier-1 widgets: Text, Container, Row, Column, Padding, SizedBox, Icon, Button. Tier-2 widgets are specified in the doc but not implemented here; their `type` values parse as Unsupported until added.
- Three-layer validation (structure, per-widget props, tree invariants) with path-addressed error messages.
- Unsupported-node wrapping on parse and lossless unwrapping on serialize.
- Stable ID utilities (`prefix_nanoid(10)`).
- `migrate(raw)` entry point (v1 only) that reads `schemaVersion` first and rejects newer versions.
- A valid sample project fixture.
- Tree utilities: lookup by ID, parent/path lookup, recursive ID regeneration.

## Out of scope
- Commands, canvas, UI, codegen, persistence.

## Acceptance criteria
- Valid fixture parses; malformed documents are rejected with path-addressed errors.
- Unknown prop key on a known widget is rejected; it is not silently dropped.
- Child arity and allowed-parent violations are rejected.
- Widget defaults are generated without shared mutable objects.
- Node IDs are unique in the fixture and after ID regeneration.
- Unknown node type round-trips (parse then serialize) byte-equivalent without dropping data, including its children.
- `schemaVersion` greater than supported yields a clear error.
- Unit tests cover schema, defaults, arity/parent rules, lookup, ID regeneration, and the unsupported round-trip.

## Claude Code prompt
Implement T002 using `docs/EDITOR_MODEL.md` as the source of truth. Keep schema and registry framework-independent (no React). Implement the two-phase props validation described there. Add tests and update the doc if you need a justified schema refinement (and bump notes in the versioning section if it is breaking). Do not implement canvas UI, commands, or codegen in this task.
