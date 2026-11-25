# Flutter Layout Mapping

## Principle
Represent Flutter layout intent in the document. Do not model all elements as absolute-positioned boxes.

## Mapping
- `Column` / `Row`: ordered children plus main/cross axis alignment and spacing.
- `Padding`: explicit EdgeInsets values.
- `Container`: optional width/height, padding, margin, color, border, radius.
- `Expanded` / `Flexible`: flex and fit values; valid only under Row/Column.
- `Stack` / `Positioned`: `Positioned` is its own widget node (valid only directly under `Stack`), matching the emitted Dart one-to-one. Children of a `Stack` without `Positioned` are aligned by `Stack.alignment`.
- `Align` / `Center`: alignment enum.
- `SizedBox`: width/height or spacing.
- `ListView` / `GridView`: supported configuration subset and scroll behavior.

## Constraints
- Validate parent-child constraints (e.g. Expanded under Row/Column).
- Provide a visual warning for unsupported or invalid layouts.
- Canvas preview should approximate Flutter layout; generated Flutter is the final authority.
- Avoid CSS-only behavior that cannot be expressed in Flutter output.

## Known canvas-vs-Flutter fidelity gaps
Flutter lays out by constraints (parent passes min/max, child picks a size); CSS flex does not. Cases that diverge (to be filled in during the vertical-slice checkpoint and T012):
- `Expanded`/`Flexible` inside an axis with unbounded main size (e.g. `Column` in a vertical `ListView`) is a Flutter runtime error; the canvas must show a diagnostic, not "work".
- `Container` with no child and no size expands to fill in Flutter, collapses in default CSS.
- `Stack` sizing (non-positioned children set size; positioned children do not).
Each gap is either emulated in the preview renderer or surfaced as a diagnostic.

## Implemented model
`src/core/layout/constraints.ts` tracks, per node, whether each axis is *bounded* and whether the parent forces it *tight*:
- Screen root: bounded both axes, inside a simulated safe area (44px top, 34px bottom).
- `Column` gives non-flex children an unbounded height; `Row` an unbounded width. `Expanded`/`Flexible`/`Spacer` children share the bounded main axis. `Expanded` (and tight `Flexible`) force their child to fill it.
- `Container`/`SizedBox` with a fixed size bound that axis for their child. `Padding` passes constraints through. `Positioned` bounds an axis only when width/height or both opposite edges are set.
- A node *fills* an axis when it is bounded and (`Row`/`Column` with `mainAxisSize.max` or a flex child, cross-axis `stretch`, `Center`/`Align`, a childless `Container`, `infinity` sizes, …). The preview turns this into CSS; `validateLayout` reuses it for diagnostics (`layout/unbounded-flex`, `layout/unbounded-stretch`, `layout/infinite-in-unbounded`, `layout/overflow`).

Known remaining gaps: no intrinsic text measurement (overflow is estimated only from fixed sizes), loose `Flexible` uses `flex: 0 1 auto`, `Stack` sizing is approximated with a CSS grid, and `Container` margin on filled axes uses `calc()`.

## MVP limitation
Responsive breakpoints and advanced intrinsic sizing are future tasks. Start with device frame presets and standard Flutter constraints.
