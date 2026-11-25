# Product Brief

## Vision
A polished desktop web application for designing Flutter mobile interfaces visually, with drag-and-drop composition and clean, editable Dart output.

## Primary user
A Flutter developer, designer, or product builder who wants to assemble screens quickly without writing every layout widget by hand, while retaining control over generated code.

## MVP outcomes
1. Create a project and multiple screens.
2. Add widgets from a library onto a visual canvas.
3. Select/reorder widgets through canvas and widget tree.
4. Edit properties in a contextual inspector.
5. Use common Flutter layout widgets (Row, Column, Stack, Padding, Container, Expanded, etc.).
6. Save projects locally in the browser.
7. Generate readable Dart code for supported widgets.
8. Export project JSON and generated Dart files.

## Non-goals for MVP
- Full backend collaboration / multiplayer editing
- Native Android/iOS compilation on the 4 GB VPS
- AI-first screen generation
- Full Flutter IDE or arbitrary Dart runtime execution
- Marketplace, billing, team management

## Product principles
- Design-first and visual-first.
- The document model is canonical; canvas is a projection of it.
- Generated code must be deterministic and readable.
- Use real Flutter layout semantics, not only absolute coordinates.
- Progressive complexity: basic properties first, advanced constraints later.

## Success criteria
- New user can create a screen, add a Column and three children, change properties, and export Dart without reading docs.
- Selecting a node in the canvas selects the same node in the tree and inspector.
- Undo/redo preserves document validity.
- Exported Dart is formatted, compiles for the supported widget subset, and contains no editor-only metadata.
