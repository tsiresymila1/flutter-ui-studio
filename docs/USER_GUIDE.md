# User Guide

Flutter UI Studio runs entirely in your browser. Projects are stored locally (IndexedDB); nothing is uploaded.

## 1. Create a screen
1. Open the app. A project with one empty screen is created (or your last project is restored).
2. Rename the project in the toolbar. Use **Projects** to create, open, delete or import projects.
3. Pick a device in the toolbar (changes the screen size) and use zoom/fit to frame it.
4. Use the **Screens** tab to add, rename (double-click), duplicate or delete screens.

## 2. Add widgets
- **Drag** a widget from the **Widgets** tab onto the canvas. The target highlights green (valid) or red (invalid) and the cursor label says why.
- Dropping on a container adds inside it; dropping on a leaf widget adds after it.
- **Keyboard / no drag:** select a widget (canvas or Layers) and press the **+** button next to a library item. The widget goes inside the selected container, or after the selected widget.

## 3. Select and edit
- Click a widget on the canvas, or a row in **Layers**: both stay in sync with the **Inspector**.
- The inspector only shows properties of the selected widget. Optional properties show **+ Set …** and can be cleared with ×. Invalid values show an inline error and are never applied.
- In **Layers**: rename (double-click or F2), hide, lock, move up/down, duplicate, delete. Hidden/locked are editor-only and never appear in the exported code.

## 4. Theme tokens
The **Theme** tab holds color and text-style tokens. Apply them from the inspector (color source dropdown, “Text style”). Changing a token updates every widget using it. A token that is still used cannot be deleted.

## 5. Undo / redo
Ctrl/⌘+Z and Ctrl/⌘+Shift+Z, or the toolbar buttons (tooltips name the action). Press `?` for all shortcuts.

## 6. Save, export, import
- Changes autosave about 0.8 s after you stop editing. The toolbar shows **Saved locally**, **Unsaved changes**, or **Save failed** (with Retry).
- **Export ▸ Dart files** downloads one `.dart` file per screen plus theme tokens, a manifest and a README. **Export ▸ Project JSON** downloads `<name>.flutter-ui-studio.json`.
- **Projects ▸ Import JSON…** validates the file first. Invalid files list their errors and change nothing. A valid file is imported as a **new** project after you confirm; it never overwrites an existing one.
- The bottom **Dart code** panel shows the generated code live; **Diagnostics** lists layout and export problems (click one to jump to the widget).

## Using the exported code
Copy `lib/` into a Flutter project (Flutter 3.27+, Dart 3). Screens are `StatelessWidget`s wrapped in `Scaffold` + `SafeArea`. Button handlers are empty `() {}` stubs.
