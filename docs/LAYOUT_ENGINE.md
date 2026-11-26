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

Scroll and form widgets: `ListView`/`GridView`/`SingleChildScrollView` hand their children an unbounded main axis (`ListView` also a tight cross axis, `GridView` tight cells). A non-`shrinkWrap` `ListView`/`GridView` with an unbounded main axis is `layout/unbounded-scroll`; a `TextField` with unbounded width is `layout/unbounded-textfield`. `AspectRatio` tightens its child on both axes. A `Button` with `minWidth: infinity` fills a bounded row. Component instances are expanded (`expandInstances`) before layout and rendering, so the canvas and diagnostics see the real tree; diagnostics found inside an instance are reported on the instance. Gaps: `Center`/`Align` size factors, `GridView` horizontal cells, `Wrap` run sizing, `TextField` decoration metrics (a smaller `SizedBox` shrinks the field, a taller one does not grow it, as in Flutter) and Material button/switch/checkbox visuals are approximate; circle `BoxShape` on a non-square box renders as an ellipse.

Known remaining gaps: no intrinsic text measurement (overflow is estimated only from fixed sizes), loose `Flexible` uses `flex: 0 1 auto`, `Stack` sizing is approximated with a CSS grid, and `Container` margin on filled axes uses `calc()`.

## Tight constraints through wrappers
`SizedBox`/`Container` with a fixed size (or `infinity` when the parent is bounded) hand their child *tight* constraints on that axis, like Flutter's `ConstrainedBox`; `Container(alignment: …)` goes through `Align` and loosens them again. `Padding`, `Card`, `Opacity` pass tightness on (deflated by the padding), `Expanded`/tight `Flexible` tighten the main axis, `Center`/`Align` children are loose; `Column`/`Row` children are loose except on the cross axis when it is `stretch` (tight, when bounded). The Scaffold body itself is *loose* (Flutter hands it `min: 0`), so a root `Column` is only as wide as its widest child unless it uses `stretch`. Boxes and buttons fill a tight axis (`Button`, `IconButton`, containers, rows…); intrinsic leaves (`Text`, `Icon`, `Checkbox`, `Switch`) keep their size. Result: `SizedBox(width: infinity, child: Button)` and `Expanded > Padding > Button` stretch the button, a plain `Column > Padding > Button` does not. A `Button` with `minWidth: infinity` directly in a `Row` is reported as an error (Flutter throws "BoxConstraints forces an infinite width"); wrap it in `Expanded`.

## Screen chrome
The screen body is the device height minus the simulated safe areas (44 top / 34 bottom) minus the app bar (56) and the Material 3 navigation bar (80) when the screen defines them (`scaffoldInsets`). Exported code wraps the body in `SafeArea`; `Scaffold` removes the covered insets itself, so the preview matches. The floating action button floats above the content and does not take layout space.

## MVP limitation
Responsive breakpoints and advanced intrinsic sizing are future tasks. Start with device frame presets and standard Flutter constraints.

## Canvas fidelity notes (compared with DartPad)
- **Colors**: without `theme.app` the canvas paints with Flutter's own default scheme (`_colorSchemeLightM3`: surface `#FEF7FF`, `onSurface` `#1D1B20`, …).
- **Icons**: the canvas draws the real *Material Icons* glyphs (the `material-icons` package, bundled), the font Flutter's `Icons.<name>` uses, not an outline substitute.
- **Text fields at rest** (not focused): with text, a floating 12 px label plus the text; empty, the label is the 16 px placeholder and the hint stays hidden (Flutter shows the hint only on focus).
- **Tight constraints**: `Icon`, `Checkbox` and `Switch` take the whole width under a tight width (a `stretch` column) and center their glyph, as Flutter does.


## Fidelity check against real Flutter (Local Run)
The canvas was compared pixel by pixel with the app that `flutter run` serves (showcase project, 393×852, light). Fixed from that: the app bar of Material 3 has **no shadow**; when `elevation > 0` it gets the *surface tint* (the primary color blended in, 5% at elevation 1 up to 14% at 12), `applySurfaceTint`; a `TabBar` is **74px** tall when a tab has an icon (48 text-only) with a 1px `outlineVariant` divider, the selected tab uses `primary` (label and 2px indicator) and the others `onSurfaceVariant`; `BoxShape.circle` paints the largest centered circle, not an ellipse, when the box is not square; a `Container`'s `maxWidth`/`maxHeight` yield to a tight parent (a stretched `Column` child fills the width). Still approximate: image placeholders (the canvas draws a crossed box, Flutter an error widget), text anti-aliasing, and the exact shadow blur.
