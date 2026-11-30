---
name: flutter-ui-studio
description: Product knowledge for the Flutter UI Studio visual Flutter editor in this repository. Use this skill whenever a task touches the studio itself — editor UI, canvas, widget tree, inspector, document model, commands/history, codegen, starters/templates, AI panel, MCP bridges, previews, persistence, export, testing or Flutter validation. It explains what the product is, where each responsibility lives, and which checks prove a change works. Trigger even when the user only says "the studio", "the editor", "the template", "the AI panel", or asks to add a feature to this project.
---

# Flutter UI Studio — product knowledge

Flutter UI Studio is a local-first visual editor for Flutter mobile interfaces. A user composes screens from widgets on a canvas, edits properties in an inspector, wires state and flows, previews the result, and exports deterministic Flutter/Dart code. Nothing requires a cloud service for the MVP: projects are stored in the browser (IndexedDB), and generation runs locally.

## The mental model

1. A **ProjectDocument** is the source of truth: screens, a widget tree per screen, theme, state variables, functions, flows, components, custom widgets, connections.
2. Every edit is a **Command** returning a new document; history gives undo/redo. Never mutate the document in place outside a command.
3. **Codegen** turns that document into a Flutter app (pages, state providers, router, actions, theme, tests). Generated code must compile with `flutter analyze` and pass `flutter test`.
4. The **canvas** renders the same widget model the editor manipulates, so what you edit is what you export.

## Where things live

| Area | Path | Responsibility |
|---|---|---|
| Product/architecture/tasks | `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/EDITOR_MODEL.md`, `docs/EDITOR_UX.md`, `docs/ROADMAP.md`, `docs/tasks/` | Read these before design or architecture changes. |
| Editor shell/toolbar/store | `src/features/editor/` | Panels, selection, commands, history, autosave. |
| Canvas | `src/features/canvas/` | Rendering, selection, drag/drop, device frames. |
| Widget tree / inspector | `src/features/widget-tree/`, `src/features/inspector/` | Hierarchy and property panels. |
| Code, preview, Dart view | `src/features/code/` | Dart export, DartPad preview, zip export, local runner. |
| Document model | `src/core/document/` | Types, schemas, factory, validators, flow model, widget registry, starters/templates. |
| Commands | `src/core/commands/` | Document mutations and history. |
| Codegen | `src/core/codegen/` | Deterministic Dart generation + golden tests. |
| Persistence | `src/core/persistence/` | IndexedDB, project file import/export, asset store. |
| Server bridges | `src/server/`, `src/app/api/` | AI providers, MCP client and MCP server/SSE relay, flutter runner, LSP, GitHub. |
| AI UI | `src/features/ai/`, `src/features/mcp/` | AI dialog and inverse-MCP control. |

See `references/design-system.md` for the visual language shared by the ten starter templates and the AI panel. See `docs/PERFORMANCE.md` for measured large-tree thresholds and the no-memoization decision.

## Working rules

- Work from a task file in `docs/tasks/`. Do not mark it done before its acceptance criteria pass.
- If task instructions conflict with the architecture docs, stop and explain the conflict instead of inventing a new architecture.
- Changes that alter the document schema need schema-doc and migration/version notes.
- Keep local-first: no external service or API key in the MVP. Server-side AI keys stay in the server environment, never in a project or export.
- Use the studio's own model (screens, flows, variables, functions, custom widgets) rather than hardcoding UI outside it.
- Every starter must be a real editable project: seeded sample data, navigation, undoable edits, and light theme from the shared design system.

## Verification checklist

Run these before claiming a change works:

```bash
pnpm -s typecheck
pnpm -s lint
pnpm -s test
bash scripts/starters-check.sh   # flutter analyze on all ten exported starters
bash scripts/gspend-check.sh     # full G-Spend Flutter analyze + test
bash scripts/gspend-preview-check.sh  # DartPad preview project compiles
```

For UI work, also render or screenshot the affected screen: the in-app browser must be attached, or use the jsdom tests. For template/design work, run `bash scripts/template-captures.sh` and inspect `exports/template-captures-real/contact-sheet.png`.

## Known constraints and hard-won fixes

- `fl_chart` is unavailable in the offline DartPad preview. G-Spend uses a pure-Flutter chart (`Row` + `Container` + `Colors.blue`) so previews compile.
- Flow blocks must declare state imports via `claimVariable` in codegen; otherwise generated Dart references undefined providers.
- The browser is the document store. A deployed server can only drive the editor through the inverse-MCP SSE relay (`/api/bridge/stream` → `/api/bridge/respond` → `/api/mcp/server`), never by reading a server database.
- Local AI providers (Ollama, Claude Code CLI, Codex CLI, OpenCode CLI) refuse requests from a remote browser; API providers are an explicit opt-in.
- Chrome headless enforces a minimum viewport width of 500px. Capture Flutter Web at 500×939, crop to 500×852 and scale to 393×852; a 393px window silently clips the layout.
