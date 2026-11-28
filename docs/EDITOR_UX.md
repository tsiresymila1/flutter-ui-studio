# Editor UX Specification

## Desktop layout
- Top toolbar: project name, undo/redo, device preset, zoom, preview, export.
- Left dock: tabs for Widgets, Screens, Layers, Assets, Components.
- Center: canvas with background grid, device frame, screen content, selection overlays.
- Right inspector: contextual properties for selected widget; layout/style/text sections.
- Bottom panel (collapsible): Dart code, diagnostics, preview logs.

## Core interactions
- Drag widget from library to canvas or tree.
- Drop into valid container; show clear insertion indicator.
- Click canvas node selects it; shift-click may be supported for multi-select later.
- Select tree row to focus/select corresponding canvas node.
- Reorder siblings by drag-and-drop.
- Delete selected node with confirmation only for destructive multi-node actions.
- Duplicate node with fresh IDs recursively.
- Rename layers without changing widget type.
- Lock/hide nodes for editing; these are editor metadata only.
- Zoom and pan canvas; fit screen to viewport.

## Inspector
- Show only properties applicable to selected widget.
- Group controls: Layout, Size, Alignment, Spacing, Decoration, Text, Behavior.
- Use dropdowns for enums and typed inputs for numbers/strings/colors.
- Validate values and show inline errors; invalid drafts must not corrupt document.

## Responsive behavior
- MVP target is desktop >= 1280px wide.
- At narrower widths, panels may collapse into drawers; canvas remains usable.
- Never let inspector or widget library cover the canvas without a way to reopen/close.

## Accessibility
- Keyboard selection, deletion, and undo/redo.
- Focus visible for all controls.
- Labels and tooltips for icon-only buttons.
- Drag-and-drop must have a keyboard-accessible alternative (tree move actions).

## Keyboard map and walkthrough (T019)
| Action | Keys |
|---|---|
| Undo / redo | Ctrl/⌘+Z, Ctrl/⌘+Shift+Z (Ctrl+Y) |
| Delete / duplicate | Delete or Backspace, Ctrl/⌘+D |
| Move among siblings | Alt+↑ / Alt+↓ |
| Move out of / into container | Alt+← / Alt+→ |
| Select parent / deselect | Shift+Enter / Esc |
| Zoom in, out, 100%, fit | Ctrl/⌘+=, Ctrl/⌘+−, Ctrl/⌘+0, Ctrl/⌘+1 |
| Layers tree | ↑ ↓ Home End, ← → expand/collapse, F2 rename |
| Pan | Space+drag, middle mouse |
| Help | ? |

Shortcuts do not fire when an input, textarea, select, contenteditable or Monaco has focus (`src/features/editor/shortcuts.ts`, unit-tested).

Manual keyboard walkthrough (no mouse): Tab to the Widgets tab → arrow to a widget → Tab to its **+** button → Enter (adds into/after the selection) → Layers tab → arrows to select → Tab into the Inspector → edit → Alt+↑ to reorder → Ctrl/⌘+Z. The canvas itself is not keyboard-navigable; Layers is the keyboard equivalent.

## Narrow desktops (T020)
Below ~1100px the inspector starts collapsed and below ~900px the left dock too; toolbar toggles reopen them as resizable panels (no overlap). Not verified in a real narrow viewport.

## Dart body editors (T023)
The function and custom-widget body editors offer completion scoped to their own model: the parameters or props in scope first (with their Dart types), then project variables/functions and common Dart/Flutter snippets. Structural problems (unmatched delimiters, unterminated strings or comments) appear as Monaco markers under the `studio-dart` owner while typing; the existing save-time check still gates the draft. Monaco is loaded from a CDN and the plain-textarea fallback keeps working offline. This is not a Dart compiler: real type errors still need Preview / Run.

## Flow editor palette (T021)
The node palette and the `+` menu on a free port both have a search box. Groups (Logic, Data, Screen, Network, Supabase, Device) collapse and show how many nodes they contain. By default only nodes that can be added now are listed — a node needing a variable or a connection is hidden until "Show unavailable nodes" is pressed; its reason is then shown with the entry. Labels wrap instead of being truncated, and the hint stays pinned at the bottom. Below the desktop breakpoint the palette, canvas and settings stack vertically.

To build `if / else if / else`, add an If, then an Else if on its ✗ port and chain more Else if nodes the same way; the last ✗ port can hold the final else. For each needs two JSON variables (the list and the current item), and offers an optional whole-number index. Update several variables keeps up to eight writes in one node; add a new write chooses a variable not already listed. Print to console shows an operand while previewing.
