# Theme modes, screen body / status bar, and routing guards — design

Status: **approved by the owner; implementation under way** (decisions below were chosen by the owner in chat on 2026-11-26).

## Intent
Exported apps must behave like real apps: a screen is not always a `Column`, the status bar is configurable, routes can be protected and have 404/error screens, and the theme has a real light and dark configuration whose colors widgets can follow. These are the gaps that stop a generated project from being shippable.

## Goals
1. Light and dark theme configured separately, previewable on the canvas.
2. Colors that follow the theme (roles and tokens), including tokens with a dark value.
3. Screen root can be any of Column / ListView / Scroll view / Stack / Center; status bar and safe area configurable.
4. Route guards (conditions on variables → redirect), a 404 screen and an error screen.

## Non-goals
Per-property light/dark values other than colors and Image; hiding the status bar; custom page transitions; deep-link config; an auth backend; persistence of guard variables (see Limits); ThemeData component themes.

## Decisions (owner)
| Topic | Choice |
|---|---|
| Screen body | Change the root type (Column, ListView, Scroll view = `SingleChildScrollView`→`Column`, Stack, Center), children kept. Plus a generic "Wrap in…" action. |
| Theme depth | Seed per mode + optional per-role overrides; dark inherits light unless overridden; tokens get an optional dark value. |
| 404 / error | 404 = go_router `errorBuilder`; error = replaces Flutter's build-error widget (`ErrorWidget.builder`). Two separate screens. |
| Guards | Conditions on variables (flow condition builder), redirect screen, scope all / only / all-except. Several guards, checked in order. |

## Approaches considered
- *Scrollable toggle* instead of changing the root type: smaller, but never gives a Stack/ListView root. Rejected by the owner.
- *Full color scheme per mode*: most control, heaviest UI, most export code. Rejected.
- *Single "requires login" flag*: no roles/other conditions. Rejected.

## Design

### A. Theme (phase 1)
**Model** (additive, optional, no schema-version bump; old files load unchanged):
- `AppTheme` keeps `seedColor` (= the light seed), `themeMode`, `useMaterial3`, `fontFamily`; adds `lightOverrides?: Partial<Record<ColorRole, hex>>`, `dark?: { seedColor?: hex; overrides?: Partial<Record<ColorRole, hex>> }`, `themeModeVariableId?: string` (a global bool variable "dark mode").
- `ColorToken` adds `darkValue?: hex`.
- Editor-only state (not in the document): `previewBrightness: "light" | "dark"`; defaults to dark when `themeMode` is dark, else light. A ☀/☾ toggle in the toolbar switches the canvas.

**Canvas**: `canvasScheme(app, brightness)` = `schemeFromSeed(seed, dark)` then the overrides of that mode. Tokens resolve to `darkValue ?? value` in dark preview.

**Export** (`lib/core/theme/app_theme.dart`):
- `AppTheme.light()` / `dark()` = `ColorScheme.fromSeed(seedColor, brightness).copyWith(<overrides>)`.
- **As built:** tokens with a `darkValue` are exported as `static Color name(BuildContext context)` getters on `AppColors` (they read `Theme.of(context).brightness`) and used as `AppColors.name(context)`; tokens without one stay constants. Widgets that use a themed token are not `const`. (A `ThemeExtension` was considered and dropped: no lerp need, much more generated code.)
- `MaterialApp.router(themeMode: …)`: fixed mode, or `ref.watch(<var>) ? ThemeMode.dark : ThemeMode.light` when `themeModeVariableId` is set (the `App` widget reads it under the `ProviderScope`).
- Image `darkAssetId`: **deferred** (colors first; a themed asset needs the asset picker changes).
- Roles in text-style tokens: **deferred** (those styles are constants today; a themed token or role there is refused with a clear message).

**UI**: Theme tab → "Light" and "Dark" sections (seed + role override list, "inherit" default for dark); Colors list gets a "Dark" swatch per token; toolbar toggle.

### B. Screen body and status bar (phase 2)
**Body**: command `setScreenBody(screenId, kind)`; the root node id is kept (selection, history). Rules: Column↔Row-style props that no longer apply are dropped; Column→ListView keeps the children as list items; →Scroll view wraps the children in a Column inside `SingleChildScrollView`; →Stack/Center: Center holds one child, so children are wrapped in a Column. One undoable command. Layout validator already reports unbounded-axis problems (e.g. `Expanded` in a scroll view). Generic `wrapNode(nodeId, type)` for Padding, Center, Container, SizedBox, Expanded, Card, SingleChildScrollView, available in Layers and the inspector.

**Status bar / safe area** on `ScreenDocument`: `statusBar?: { icons: "auto" | "light" | "dark"; color?: ColorValue; edgeToEdge?: boolean }`, `safeArea?: { top: boolean; bottom: boolean }` (default true/true = today).
- Export: `AnnotatedRegion<SystemUiOverlayStyle>` around the `Scaffold` (`statusBarIconBrightness`, iOS `statusBarBrightness` inverse, `statusBarColor`; `auto` = from the page background's luminance); `SafeArea(top:, bottom:)`; `edgeToEdge` = `extendBodyBehindAppBar` + transparent bar + `SafeArea(top: false)`.
- Canvas: status icons follow `icons`/`auto`; `edgeToEdge` / `safeArea.top=false` lets content go under the bar. The fixed `SAFE_AREA` constant becomes per-screen insets (callers found by the builder: canvas, layout validator, scaffold insets).

### C. Routing (phase 3)
**Model** `doc.routing?: { guards: Guard[]; notFoundScreenId?: string; errorScreenId?: string }`, `Guard = { id, name, condition: Condition, redirectTo: screenId, scope: { mode: "all" | "only" | "except"; screenIds: string[] } }`.
- A guard **blocks** when its condition is true (e.g. `isLoggedIn == false`), covering the screens in scope; the first matching guard in order redirects.
- Conditions use only literal and variable operands, and only app-scope (global) variables (no event/output/screen/component variables).
- Invariants (Zod + `validateInvariants`): `redirectTo` exists and is not covered by its own guard; `notFound`/`error` screens exist; `deleteScreen` removes guards that redirect to it, drops it from scopes and clears the 404/error picks, like navigate steps today.

**Export**: the router is built in a provider so `redirect` can read variables:
```dart
final routerProvider = Provider<GoRouter>((ref) {
  final refresh = ValueNotifier<int>(0);
  ref.listen(isLoggedInProvider, (_, __) => refresh.value++);   // one per variable a guard reads
  ref.onDispose(refresh.dispose);
  return GoRouter(
    refreshListenable: refresh,
    redirect: (context, state) {
      if (!ref.read(isLoggedInProvider) && state.fullPath != '/login') return '/login';
      return null;
    },
    errorBuilder: (context, state) => const NotFoundScreen(),
    routes: [...],
  );
});
```
Scope matching uses `state.fullPath` (route pattern, so `/product/:id` matches). The error screen is set in `main()`: `ErrorWidget.builder = (details) => const ErrorScreen();` in release only (`kReleaseMode`) so debug keeps Flutter's red screen. Dynamic path params already work and are unchanged.

**UI**: Screens tab → "Routing" section: table of screens with path, params and guard badges; Guards list (name, condition builder reused from flows, redirect select, scope); 404 and error screen selects. All selects are Radix `SimpleSelect`.

## Limits (stated to the owner)
- Guard variables are restored from secure storage when marked *Keep between launches* (phase 0); otherwise they start at their initial value on every launch.
- The error screen is a replacement widget inside the failed subtree, not a full-app screen; it needs only a `Scaffold`.
- `ThemeExtension` tokens cannot be used in `const` widgets.

## Testing
Unit: commands (`setScreenBody`, `wrapNode`, theme/token/guard/status commands, delete-screen cleanup), schema/invariants, canvas scheme with overrides, codegen strings. Real Flutter: generate a project with dark overrides, a themed token, a guard and 404/error screens; `flutter analyze` clean, and a widget test that a logged-out launch lands on Login, then setting the variable navigates onward, and an unknown path shows the 404 screen. UI tests for the new panels; no native `<select>`.

## Phases (each its own spec-sized plan, commit and push)
0. **Persistence (done):** global variables can be kept between launches with `flutter_secure_storage` (loaded before `runApp`), and the Storage flow block has a secure backend. This removes the "guard variables reset on launch" limit below.
1. Theme: modes, overrides, themed tokens, preview toggle, `themeModeVariableId`, Image dark asset.
2. Screen body, "Wrap in…", status bar, safe area.
3. Routing guards, 404, error screen.

## Left to the builder
Exact UI placement and labels; Dart formatting of generated code; the per-screen inset refactor details; how to name `AppColors` fields when token names clash with Dart keywords.
