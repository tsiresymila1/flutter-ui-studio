# Flutter UI Studio — product knowledge

Flutter UI Studio is a visual-first Flutter interface builder. A user composes screens from widgets on a canvas, edits properties in an inspector, wires state and flows, previews the result, and exports deterministic Flutter/Dart code. Projects are stored in the browser (IndexedDB); the server can optionally host a Flutter builder container for APK builds and AI providers.

## The mental model

1. A **ProjectDocument** is the source of truth: screens, a widget tree per screen, theme, state variables, functions, flows, components, custom widgets, connections, mobile config, localization, code overrides.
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
| Code, preview, Dart view | `src/features/code/` | Dart export, DartPad preview, zip export, local runner, **editable code panel with per-file overrides** (`doc.codeOverrides`). |
| Document model | `src/core/document/` | Types, schemas, factory, validators, flow model, widget registry, starters/templates, **responsive**, **animations**, **mobile config**. |
| Commands | `src/core/commands/` | Document mutations and history. |
| Codegen | `src/core/codegen/` | Deterministic Dart generation + golden tests. |
| Persistence | `src/core/persistence/` | IndexedDB, project file import/export, asset store. |
| Server bridges | `src/server/`, `src/app/api/` | AI providers, MCP client and MCP server/SSE relay, Flutter runner, LSP, GitHub, **APK builder**. |
| AI UI | `src/features/ai/`, `src/features/mcp/` | AI dialog (screen generation, flow generation, explain) and inverse-MCP control. |
| Mobile config | `src/features/mobile/` | Mobile app panel: identity, SDK versions, 28 permissions, native file editor. |
| Localization | `src/features/localization/` | Multi-locale ARB editor. |
| Push console | `src/features/push/` | FCM push notification composer (requires `FIREBASE_SERVICE_ACCOUNT`). |
| Marketplace | `src/features/projects/MarketplaceSection.tsx` | Community template registry (`public/templates/community.json`). |
| Builder container | `builder/server.mjs` | Async APK build server (Flutter SDK, job queue, polling). |

See `references/design-system.md` for the visual language shared by the ten starter templates and the AI panel. See `docs/PERFORMANCE.md` for measured large-tree thresholds and the no-memoization decision.

## Working rules

- Work from a task file in `docs/tasks/`. Do not mark it done before its acceptance criteria pass.
- If task instructions conflict with the architecture docs, stop and explain the conflict instead of inventing a new architecture.
- Changes that alter the document schema need schema-doc and migration/version notes.
- The server optionally hosts a Flutter builder (`BUILDER_URL`); keep the main image small.
- Server-side AI keys and Firebase service accounts stay in the server environment, never in a project or export.
- Use the studio's own model (screens, flows, variables, functions, custom widgets) rather than hardcoding UI outside it.
- Every starter must be a real editable project: seeded sample data, navigation, undoable edits, and light theme from the shared design system.

## Verification checklist

Run these before claiming a change works:

```bash
pnpm -s typecheck
pnpm -s lint
pnpm -s test
pnpm -s test:e2e           # 18 UI checks in headless Chrome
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
- `firebase-admin` needs `allowBuilds` entries in `pnpm-workspace.yaml` for `@firebase/util` and `protobufjs`; CI fails without them.
- The APK builder is async (job ID + polling), not a blocking request; the APK stays in memory for retry during the TTL (10 min).
- `main` is branch-protected: `check`, `ai-roundtrip` and `ui-e2e` must pass before a PR can merge.
