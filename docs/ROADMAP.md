# Roadmap

Tasks are designed for sequential execution by Claude Code. Mark status in each task file only after its acceptance criteria pass. Task IDs are stable identifiers, **not** the execution order — follow the order below.

## Strategy
Validate the biggest risk early: does the canvas preview match generated Flutter? So the MVP builds a **thin vertical slice** first (shell → canvas → insert → inspect → generate Dart), then widens.

Ordering rules:
- Commands (T008) and history (T009) come right after the model, before any UI mutates the document. No throwaway "minimal command" code.
- Codegen core (T016) is built right after the inspector, with the tier-1 widgets only. Later tasks (T012, T013) extend the generators for the props they add.

## Milestone 0 — Foundation
- [x] T001 — Project tooling and quality baseline
- [x] T002 — Domain model, widget registry, and sample document

## Milestone 1 — Editing core (no UI)
- [x] T008 — Document commands: insert, update, delete, duplicate, reorder *(P0)*

## Milestone 2 — Vertical slice
- [x] T003 — Professional editor workspace shell
- [x] T009 — Undo/redo history
- [x] T004 — Canvas viewport and device frame
- [x] T005 — Widget library and drag/drop insertion
- [x] T006 — Widget tree and selection synchronization
- [x] T007 — Inspector and property editing
- [x] T016 — Dart codegen core and serializers (tier-1 widgets)
- [x] T017 — Code panel, diagnostics, and Dart export

**Checkpoint:** create a screen, add Column + 3 children, edit props, undo, see Dart. Compare canvas against real Flutter output before continuing; record fidelity gaps in `LAYOUT_ENGINE.md`.

## Milestone 3 — Persistence and fidelity
- [x] T010 — Local project persistence and project management
- [x] T011 — Import/export project JSON
- [x] T012 — Layout widget behavior and validation (tier-2 layout widgets; extends T016)
- [x] T013 — Styling, typography, colors, and theme tokens (extends T016)

## Milestone 4 — Polish and release (MVP)
- [x] T019 — Keyboard accessibility and shortcuts
- [x] T020 — Responsive editor panels and UX polish
- [x] T022 — Release documentation and deployment

## FlutterFlow parity
- [x] T036 — Responsive layouts: per-breakpoint visibility + tablet/desktop prop overrides (see `docs/tasks/T036-responsive-layouts.md`).
- [x] T037 — Animations & transitions: entrance presets per widget + page transitions per screen (see `docs/tasks/T037-animations.md`).
- [x] T038 — Missing widgets: Progress, Badge, Chip, Tooltip, ExpansionTile, SearchBar (see `docs/tasks/T038-widgets.md`).
- [x] T039 — Firebase backend: Auth + Firestore flow blocks, connection kind, --dart-define config (see `docs/tasks/T039-firebase.md`).
- [x] T040 — Device services: local notifications, permissions, image picker (see `docs/tasks/T040-device-services.md`).
- [x] T041 — Push notifications & storage: FCM token/topic block, local text file storage, deep links via go_router paths (see `docs/tasks/T041-cloud-storage.md`).
- [x] T042 — Monetization & analytics: Firebase Analytics, AdMob interstitial, in-app purchase query (see `docs/tasks/T042-monetization.md`).
- [x] T043 — Localization editor: extra locales + translated strings exported as ARB files (see `docs/tasks/T043-localization.md`).
- [x] T044 — Mobile app config, native files and APK build workflow (see `docs/tasks/T044-mobile.md`).
- [x] T045 — Server-side APK build (Flutter SDK builder container + /api/build/apk) (see `docs/tasks/T045-server-apk.md`).

## Post-MVP (not required for release)
- [x] T014 — Assets and image handling *(needs T010, T012, T017)*
- [x] T015 — Reusable components and parameters *(needs T008, T013, T016; includes content slots and variants)*
- [x] T023 — Widget property enrichment (Flutter API coverage) and new widgets
- [x] T024 — Actions (navigation, back, named function calls) and drag-to-move
- [x] T025 — State variables, widget bindings and `set` / variable arguments (Riverpod export). Next: flows (step lists with conditions), custom functions with Dart bodies (see `docs/superpowers/specs/`)
- [x] T026 — Per-feature export layout and functions with Dart bodies (design: `docs/superpowers/specs/2026-11-26-feature-architecture-and-functions-design.md`). Next: flows (step lists, `if/else`)
- [x] T027 — Action flows as a node graph (n8n/FlutterFlow-style editor on React Flow): update variable, call function with output/await/error port, condition builder, repeat/while loops, navigate, snackbar, wait, stop; event value operand; legacy step lists migrate to graphs (design: `docs/superpowers/specs/2026-11-27-action-flows-design.md`). Next: page-load trigger, built-in API calls, dialogs
- [x] T028 — Flow blocks (dialog, bottom sheet, HTTP, local/secure storage, open URL, copy, share, haptics), realistic phone skins per device, and persisted global variables with `flutter_secure_storage`
- [x] T029 — Light/dark theme modes: seed per mode + role overrides, tokens with a dark value, canvas sun/moon preview, dark-mode variable (design: `docs/superpowers/specs/2026-11-26-theme-screen-body-routing-design.md`)
- [x] T030 — Screen body types (Column / List / Scroll view / Stack / Center), "Wrap in…", status bar and safe area settings
- [x] T031 — Routing: guards (conditions on global variables → redirect), 404 screen, error screen. Next: an on-screen-load trigger, JSON/list binding for HTTP results, TextField controllers
- [x] T018 — Flutter Web preview integration
- [x] T032 — Platform: `#` variable suggestions, code library (dependencies, custom functions/widgets), GitHub push with branches, backend connections (REST, Supabase, Firebase…). Plan and open questions: `docs/superpowers/specs/2026-11-27-platform-roadmap.md`
- [x] T021 — Performance, large trees, and reliability *(voir `docs/PERFORMANCE.md`)*

## Execution order (summary)
T001 → T002 → T008 → T003 → T009 → T004 → T005 → T006 → T007 → T016 → T017 → *checkpoint* → T010 → T011 → T012 → T013 → T019 → T020 → T022. Then post-MVP items as needed.
