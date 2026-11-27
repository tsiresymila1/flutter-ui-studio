# Architecture

## High-level layers

```text
Next.js App Router
  └─ Editor UI (toolbar, panels, canvas, inspector)
       ├─ Editor state (selection, zoom, active panel, viewport)
       └─ Commands / document mutations
            └─ Project Document (versioned JSON, source of truth)
                 ├─ Canvas renderer
                 ├─ Widget tree renderer
                 ├─ Property inspector
                 ├─ Local persistence (IndexedDB)
                 └─ Dart code generator
```

## Boundaries
- **UI layer:** React components; renders state and dispatches commands.
- **Editor state:** transient selection, hover, viewport, panel visibility.
- **Document layer:** serializable screens, nodes, properties, tokens, components.
- **Commands:** validated operations that modify the document; later used by undo/redo.
- **Renderer:** maps document nodes to React canvas previews.
- **Codegen:** maps document nodes to Dart AST-like output/string. It must not import React.
- **Persistence:** stores and loads versioned documents; never stores transient selection.

## MVP choices
- Local-first; IndexedDB via `idb`.
- Zustand for UI/editor state.
- Zod for validation.
- React/SVG/HTML canvas rendering for editor interaction.
- Dart source generation; no server-side Flutter SDK required for initial export.

- Zod 4 (`zod@^4`) for all runtime validation; `immer` only inside command implementations; shadcn/ui primitives added on demand (T003).
- ESLint uses the native flat config exported by `eslint-config-next` (no `FlatCompat`).

## Folder map

```text
src/
  app/                         # Next.js routes and global styles
  features/
    editor/                    # editor shell and toolbar
    canvas/                    # viewport, device frame, node renderer
    widget-tree/               # tree and hierarchy actions
    inspector/                 # property controls
    widget-library/             # searchable draggable widgets
    components/                # reusable user components
    assets/                     # asset library
    code/                       # code viewer and export UI
  core/
    document/                   # schema, types, defaults, migrations
    commands/                   # document commands and history
    codegen/                    # Dart generation
    persistence/                # IndexedDB adapter
    layout/                     # layout mapping and constraints
  shared/                       # primitives and utilities
```

## Implemented layout (differences from the map above)
- `src/core/layout/` holds the Flutter constraint model shared by the canvas renderer and the layout validator (`validateLayout`), plus safe-area constants.
- `src/core/diagnostics.ts` is the shared diagnostic type for layout and codegen.
- `src/features/editor/store.ts` is the single zustand store: current document history (`History<ProjectDocument>`), selection, hover, zoom and panel state. The document is only ever replaced through commands (`store.run(command)`).
- `src/features/widget-library/insertion.ts` is the pure rule for where a new widget goes; the DnD provider and the Add buttons both use it.
- Store selectors must return stable references; derive objects with `useMemo` in components (an unstable selector caused an infinite render loop during development).

## State rule
Never duplicate document values inside component-local state for long-term editing. Local state is allowed for temporary input drafts; commit the final value through a command.

## Later server architecture
When collaboration/cloud projects are needed, add a separate API service and database. Keep the client document format stable and versioned. Do not introduce server dependencies into the local-only MVP.

## GitHub integration (the first server code)
Projects are still stored in the browser. The only server pieces are Next route handlers under `src/app/api/` backed by `src/server/github/`:
- `auth/github/login` and `callback` (OAuth App, `state` cookie against CSRF), `auth/session` (mode, whether configured, who; never the token), `auth/logout`.
- `github/repos` (all repositories up to 1000: page 1 gives the page count through the `Link` header, the rest are fetched in parallel; `truncated` when capped), `github/branches`, `github/push`, `github/pull-request` (Zod-validated; opens a PR or returns the already-open one; 422 "no commits" gets a readable message), `github/project` (read-only: project file + images for Open from GitHub): thin calls to the GitHub REST API with the user's token.
- The session is `{ token, login, name, avatar, exp }` sealed with AES-256-GCM (key derived from `STUDIO_SESSION_SECRET`) in an `httpOnly`, `SameSite=Lax` cookie (`Secure` over https); no session store, so sign-out only clears the cookie.
- A push uses the Git Data API (blobs for changed files only, one tree, one commit, update the ref). Request bodies are validated with Zod; **only managed paths** (`isManaged` in `client.ts`) are accepted, which keeps a push away from workflows and platform folders. Nothing is stored server side.
- Run (`src/app/api/run`, `src/server/flutter-runner.ts`) also takes `env` (secret header values of REST connections and the Supabase anon key, validated by `parseEnv`) and passes them as `--dart-define`; they live in memory only and a change restarts the app. In the browser they are kept in `localStorage` per project (`features/editor/connection-secrets.ts`), never in the project document.
- Client side: `src/features/github/` (typed `/api` calls, the push file list, the dialog, `AuthGate` (the GitHub-only login page, shown when the auth mode is `required`) and `UserMenu` (avatar and Sign out in the toolbar)). The auth mode is `STUDIO_AUTH` when set, else `required` if GitHub is configured and `optional` if not; the callback reports failures to the login page through `/?github=denied|invalid-state|failed`. The repository link is kept in `localStorage`, not in the project document.

