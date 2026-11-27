# Platform roadmap: variables everywhere, code reuse, GitHub, backends

Status: **decisions taken (2026-11-27)**: GitHub **OAuth App**; sign-in **mandatory**; **Supabase** first after REST; start with **A**. Phase A is *done*; the rest is planned. Nothing else below is built yet.

## Decisions and what they imply
- **GitHub OAuth App** (scope `repo`, or `public_repo` for public projects only). Quick to set up; broad access, so the token is stored encrypted server-side and never exposed to the page.
- **Sign-in is mandatory.** The studio is no longer purely local-first: it needs a **user record** (GitHub id, name, avatar) and, so that a person finds their work on another machine, **projects stored on the server** (Postgres, e.g. Neon through the Vercel marketplace) with the browser copy as an offline cache. This reverses the "no backend / no auth" rule of the MVP (`CLAUDE.md`), by the owner's choice: update that rule when Phase C starts. Open point: keep an offline "guest" mode for the Run runner and self-hosting (env flag `STUDIO_AUTH=off`), so the project remains usable without GitHub credentials.
- **Supabase** is the first backend connection after the REST one.

## Why
The studio now designs screens, logic, state, routing and runs the result. What stops a real app: (1) typing values with variables is clumsy, (2) logic that does not fit the blocks has no reusable home, (3) the code never leaves the browser, (4) apps cannot talk to a real backend except through a bare HTTP block.

## Done in this round
Hot-restart crash (`FormatException`): *Parse JSON* now never throws on empty or invalid text; TextField text/label/hint styles; Export menu no longer scrolls the toolbar; logo and favicon; new projects start with Flutter's blue theme (`#2196F3`).

## Phase A: variables everywhere with `#` — *done*
Typing `#` in any text field that accepts values (Text content, button label, snackbar/dialog text, HTTP URL/body, flow operands, storage key…) opens a suggestion popup, like Zoho: variables grouped by scope (global / screen / component), flow outputs in scope (`response`, `statusCode`, call results), the event value, route parameters and list-item fields. Arrow keys + Enter insert the right token (`{{state.name}}`, `{{id}}`, `{{field}}`); Esc closes; typing filters. A chip rendering of tokens inside the field is a later polish.
- One shared `<ValueInput>` component replaces the plain inputs; the available names come from one function (`namesAvailableAt(doc, location)`) reused by validation, so the popup never offers something the exporter would reject.
- Flow operands already have a source picker; `#` is the fast path in text fields.
- **Built:** `SuggestInput` (Radix popover, keyboard: arrows, Enter/Tab, Esc) in the inspector's text properties, the flow editor's message/dialog/sheet fields and typed text operands; names come from the visible variables (not JSON ones), the screen's route parameters, the list-item fields around the selected widget, and in a flow the earlier results and the event. New placeholders in flow texts: `{{out.name}}` (a call or HTTP result) and `{{event}}`; typed text operands now interpolate `{{state.x}}` too (so an HTTP URL can be `https://api/users/{{state.id}}`). A `#` inside a word or URL (`https://x/#top`) does not open the list.

## Phase B: code you write once and reuse (no backend)
Today: functions with Dart bodies (per feature, imports allowed). Next:
1. *(done)* **Dependencies panel** (Logic tab, "Packages"): the project's pub packages with version constraints (`http: ^1.2.0`), shown in `pubspec.yaml`, used by Run (a change triggers `pub get` and a full restart, already how the runners behave). Validation: package name syntax; optional lookup against pub.dev later.
2. *(done)* **Custom functions library**: typed parameters and return type, doc comment, imports; listed once, callable from any flow (*Call function* picks from the list, arguments typed), shared across features (`lib/shared/functions/`). Existing functions migrate unchanged.
3. *(done)* **Custom widgets**: a Dart `build` body and typed props (string/int/double/bool/color/widget slot), imports, and packages. The canvas shows a named placeholder box with the props you set; export writes `lib/shared/widgets/custom/<name>.dart` and the used packages. Widgets in this library can be placed like built-in ones and take actions as parameters.
- **Built (B2, B3):** see `docs/USER_GUIDE.md` and `docs/DART_CODEGEN.md`. Not built yet: custom-widget props that take an **action**, and moving functions to `lib/shared/functions/` (they still export per feature, or to the shared actions file when several screens call them).
- Risk: arbitrary Dart can break the build; diagnostics come from `flutter analyze` through Run (surface compile errors in the panel, see Phase E).
- Size: 3 to 4 days.

## Phase C: GitHub (needs a small server, still local-first) — *done: push, open-from-GitHub, pull request option, complete repository list with filter*
Goal: sign in with GitHub, choose a repository and **branch**, press **Push** to commit the generated project, optionally open a pull request.
- **Login page (done):** `AuthGate` is a GitHub-only login page; the default auth mode is `required` when GitHub is configured, `optional` otherwise (`STUDIO_AUTH` overrides). The first sign-in is the registration; the toolbar shows the user and Sign out.
- **No user database.** "Authentication" = GitHub sign-in only; the studio keeps projects in the browser as now. The token lives in an encrypted httpOnly cookie. Cloud sync of projects is a later, separate decision.
- **Push** uses the GitHub Git Data API (blobs → tree → commit → update ref), so no `git` binary: text files and images (base64), stale files removed with a tree that deletes them, one commit per push with a message you type. Branch picker (existing / create from another), repo picker (existing / create).
- **Round trip:** the push also writes `.studio/project.json` (the project document), so the repo can be reopened in the studio ("Open from GitHub").
- Server pieces: `/api/auth/github` (OAuth callback), `/api/github/*` (repos, branches, push). Env: client id/secret, cookie secret (`.env.example` updated). A GitHub **App** (fine-grained, per-repo install) is the better long-term option than an OAuth app with the broad `repo` scope.
- Size: 3 to 4 days, plus creating the GitHub app. Needs hosting with a persistent Node process or serverless routes (both fine).

## Phase D: backends, as "connections" — *D1 REST and D2 Supabase done*
A **Connection** is a named backend in the project (type + settings). It contributes: blocks in the flow editor, `pubspec` packages, initialisation in `main.dart`, and a settings form. **Secrets never go in the project or the repo**: settings are placeholders read from `--dart-define` / a generated, git-ignored `lib/env.dart`; Run reads them from a local settings file the runner keeps.
Order, from most to least certain:
1. *(done)* **REST connection** (extends the HTTP block): base URL, default headers, bearer token from secure storage, named endpoints with typed inputs, JSON response → variables. Optional OpenAPI import. *Built:* connections (base URL, headers, secret headers via `--dart-define`), named endpoints with typed inputs, the "Call endpoint" block; *not built:* OpenAPI import, bearer token from secure storage on the device, typed JSON responses. Nothing new to depend on: lowest risk, highest reuse.
2. *(done)* **Supabase** (`supabase_flutter`): init, sign up / in / out / session, table select / insert / update / delete with filters, realtime later, storage later. Mature official SDK. *Built:* a `supabase` connection kind (project URL, anon key as a `--dart-define` secret), `Supabase.initialize` in `main.dart`, blocks `supabaseAuth` (sign up / in / out) and `supabaseTable` (select into a `json` variable, insert, update, delete with equality filters), each with an `error` port; *not built:* session / current user reads, realtime, storage, other filter operators.
3. **Firebase** (`firebase_core`, auth, `cloud_firestore`): needs `flutterfire configure` on the developer's machine, so the studio generates `firebase_options.dart` placeholders and a README step; Run on web works after configuration. Heavier: do after Supabase.
4. **Convex**: no official Dart SDK; community packages exist (`dartvex`, `convex_dart`, `convex_flutter` via Rust FFI) with different trade-offs. Start from Convex's HTTP API through the REST connection, and revisit a package once one is clearly maintained.
5. **InstantDB**: no Dart/Flutter SDK found in a quick search; HTTP/WebSocket API only. Defer; the REST connection covers basic use.
- Each connector ships with: model + Zod, blocks, codegen, `flutter analyze` check of a generated sample, and a docs page. Real-backend integration is tested manually (we do not ship test credentials).
- Size: REST 3 days, Supabase 4 days, Firebase 5 days, each additional one 3 to 5 days.

## Phase E: Run quality (alongside)
Show compile errors from hot reload/restart in the panel (not only in the log); simulators and devices (iOS via serve-sim on Mac, Android via adb) as discussed; a device picker.

## Suggested order
A (`#` variables) → B (code library) → C (GitHub) → D1 (REST) → D2 (Supabase) → E → D3 (Firebase) → Convex/InstantDB if wanted.
Reason: A and B improve every project today with no server; C needs the server and the GitHub app (get that set up early, in parallel); D builds on B (packages, functions) and on secrets handling decided in C.

## Open questions for the owner
Answered: OAuth App, mandatory sign-in, Supabase first, start with A. **One repository per project** (decided 2026-11-27). Still open: (1) is a "guest" mode wanted for self-hosting/Run (see above)? (2) where do projects live: Postgres on Neon (suggested) or Supabase itself? (3) one repository per project, or a repository holding several studio projects?
