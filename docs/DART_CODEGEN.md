# Dart Code Generation

## Goal
Generate readable, deterministic Flutter Dart source from the project document.

## Requirements
- Pure function: document + options -> Dart source files.
- No React, browser, or editor-state dependencies.
- Stable formatting and import ordering.
- Clear widget nesting and sensible trailing commas.
- Editor-only metadata is omitted.
- Unsupported widgets/properties produce diagnostics; never silently produce misleading code.

## Generation stages
1. Validate project document.
2. Resolve widget registry and required imports.
3. Generate screen/widget expressions recursively.
4. Generate theme and reusable components (later milestone).
5. Emit file structure and export manifest.
6. Run formatter when available; formatter is optional for browser-only generation.

## Formatting and targets
- No `dart_style` in the browser: codegen includes its own deterministic pretty-printer. Output is formatted by construction; `dart format` remains optional on the user's side.
- Each screen is wrapped as `Scaffold(body: SafeArea(child: <root>))`; the wrapper is not part of the document.
- Option `minFlutterVersion`: `Row`/`Column` `spacing` uses the `spacing:` parameter (Flutter >= 3.27); for older targets emit `SizedBox` separators.
- Validation gate: golden outputs should pass `flutter analyze` when a Flutter SDK is available.

## Output target
Initial export can be a Dart file per screen plus `README.md` describing required Flutter packages. Later export a complete Flutter project template.

## Example mapping
- Text -> `Text('...')`
- Column -> `Column(children: [...])`
- Row -> `Row(children: [...])`
- Padding -> `Padding(padding: EdgeInsets.all(...), child: ...)`
- Container -> `Container(width: ..., decoration: ..., child: ...)`

## Components
Each `ComponentDefinition` becomes `lib/shared/widgets/<snake_name>.dart`: a `StatelessWidget` whose constructor parameters are the exposed props. Parameter Dart types come from the property control (`text` → `String`, `number` → `double`/`int`, `boolean` → `bool`, `color` → `Color`, `dimension` → `double`, `edgeInsets` → `EdgeInsets`); the definition's current value is the (const) default. Inside the body, every use of an exposed prop emits the parameter name instead of the literal. An instance emits only its overrides (`ProductCard(title: 'x')`). Screens and components import the widget files they use; class names are unique across screens and components. The manifest lists components and their parameters.

## Actions
Widget interactions are data (`Action`, see `docs/EDITOR_MODEL.md`), never code. `Button`/`IconButton` `onPressed` and `Checkbox`/`Switch`/`TextField` `onChanged` (+ `TextField.onSubmitted`) emit:
- `navigate` → `() => context.push('/details')` (`context.pushReplacement` for mode `replace`) with `package:go_router/go_router.dart` imported.
- `back` → `() => context.pop()`.
- `call` → a closure that calls the function with `ref` first (`onPressed: () => onLogin(ref)`, `onChanged: (value) => onChanged(ref, value)`); the widget becomes a `ConsumerWidget`. See *Functions* below.
A widget without an action keeps the empty handler (`() {}`); a disabled widget keeps `null`. The manifest lists stubs under `actions`.

## Layout (per feature)
```
lib/main.dart, lib/app.dart
lib/core/theme/{app_tokens,app_theme}.dart   lib/core/router/app_router.dart
lib/shared/widgets/<component>.dart          lib/shared/state/app_state.dart      lib/shared/actions/shared_actions.dart
lib/features/<screen>/presentation/<screen>_screen.dart
lib/features/<screen>/application/<screen>_state.dart     (screen-scope variables)
lib/features/<screen>/application/<screen>_actions.dart   (functions only this screen calls)
```
`<screen>` is the screen class without `Screen`, in snake_case (`HomeScreen` → `home`). A file exists only when it has content. Imports are relative (`src/core/codegen/layout.ts`), so copying `lib/` into a project still works. Router, app and manifest list these paths.

## Component state
A `component`-scope variable is exported to `lib/shared/state/<component>_state.dart` as a family provider keyed by the instance: `class TapsNotifier extends Notifier<int> { TapsNotifier(this.scope); final Object scope; … }` and `NotifierProvider.autoDispose.family<TapsNotifier, int, Object>(TapsNotifier.new)`; code reads it as `ref.watch(tapsProvider(_scope))`. A component that uses its own state becomes a `ConsumerStatefulWidget` whose `State` holds `final Object _scope = Object();` (one per instance, freed with the widget), its parameters are read through `widget` (`final title = widget.title;` at the top of `build`), and its flows are methods of the `State`. Functions in the actions files cannot see a component's variables (they have no `_scope`): pass the value as an argument.

## Flows
A flow becomes a private method of the screen/component class, called from the widget: `onPressed: () => _flow1(context, ref)` (a **named** flow gives its method that name in lowerCamelCase, `_loginUser`, with a numeric suffix on a clash; unnamed ones are `_flow1`, `_flow2`…), `onChanged: (value) => _flow2(ref, value)` (only the parameters it uses). It is `Future<void> … async` when it awaits (a waited call or a wait). Steps: `update` → `ref.read(p.notifier).set(…)` (increment `ref.read(p) + n`, toggle `!ref.read(p)`, reset to the initial literal; an int written to a double gets `.toDouble()`); `if` → `if (…) { } else { }` (`&&`, `||`, `!(…)`); `navigate`/`back` → go_router as for plain actions; `snackbar` → `ScaffoldMessenger.of(context).showSnackBar(…)`; `repeat` → `for (var i = 0; i < n.clamp(0, 1000); i++) { … }` (nested loops get `i2`, a decimal count is `.round()`); `while` → `var n = 0; while (cond && n++ < 1000) { … }` (stops after 1000 turns); `wait` → `await Future<void>.delayed(…)`; `terminate` → `return;`. The flow is exported from `flowToSteps` of the graph; unconnected nodes are skipped. Event values are null-safe (`bool? value` → `(value ?? false)`). State is **read**, never watched, inside flows. `call`: `final T out = await fn(ref, …);` (the variable is omitted when nothing uses it); with an error branch `final T out; try { out = await fn(…); } catch (_) { <steps>; return; }`. After any await a `if (!context.mounted) return;` precedes the next step (not repeated inside a branch that already ran it). Inside list/grid item templates, where row data is in scope, the flow is an inline closure instead of a method. Functions take the return type of their call sites (`void`, `T`, `Future<void>`, `Future<T>`), reported in the manifest; a stub returns the type's default; one name used with different returns is `codegen/action-signature`. Diagnostics: `codegen/flow-event` (event value without one), `codegen/flow-output`.

**More blocks.** `dialog` → `await showDialog<bool>(…AlertDialog…)` then `if (!context.mounted) return;` and `if (confirmedN == true) {…} else {…}` (dismiss counts as cancelled); `sheet` → `showModalBottomSheet`; `http` → `await http.get/post/put/patch/delete(Uri.parse(url)…).timeout(30 s)` (outputs `body`/`statusCode`, `catch (_)` runs the error branch; adds `http`); `storage` → `(await SharedPreferences.getInstance()).setString/getString/remove(key)` (`shared_preferences`; a load only writes when the key exists); `openUrl` → `launchUrl` (`url_launcher`); `copy` → `Clipboard.setData`; `share` → `SharePlus.instance.share(ShareParams(…))` (`share_plus`); `haptic` → `HapticFeedback.*`. The packages are declared in `pubspec.yaml` (`any`), each file imports only what it uses, and every awaiting block is followed by a `context.mounted` guard.

**REST connections.** Each connection becomes a class `<Name>Client` in `lib/api.dart` (package `http`, `_baseUrl`, a `_headers` getter, 30 s timeout) with one static method per endpoint: `static Future<http.Response> getUser({required String id, required num limit})`. Path `{params}` are `Uri.encodeComponent`ed into the path; other inputs are `queryParameters` (GET, DELETE) or a `jsonEncode`d body with `Content-Type: application/json` (POST, PUT, PATCH). Secret headers read `Env.<field>` from `lib/env.dart`, which only holds `String.fromEnvironment('KEY')` constants (no values); the README lists the `--dart-define` keys. The `endpoint` flow block emits `final responseN = await ApiClient.getUser(id: …, limit: …);` and keeps `body`/`statusCode` exactly like `http` (error port = `try`/`catch`). Run passes the values it is sent as `--dart-define`.

**Supabase connection.** A connection of kind `supabase` (project URL, public; no headers or endpoints; at most one per project) adds `supabase_flutter: ^2.15.0` to `pubspec.yaml` and makes `lib/main.dart` `Future<void> main() async` with `WidgetsFlutterBinding.ensureInitialized();` and `await Supabase.initialize(url: '…', publishableKey: Env.supabaseAnonKey);`. The anon key is a secret: `lib/env.dart` holds `String.fromEnvironment('SUPABASE_ANON_KEY')` only (key = connection name in upper snake case + `_ANON_KEY`), and the README lists it with the other `--dart-define` keys. Blocks use `Supabase.instance.client` inline: `supabaseAuth` → `auth.signUp(email:, password:)`, `auth.signInWithPassword(…)`, `auth.signOut()`; `supabaseTable` → `from('t').select().eq('col', value)…` (rows written to the chosen `json` variable after a `context.mounted` check), `.insert(jsonDecode(data))`, `.update(jsonDecode(data) as Map<String, dynamic>).eq(…)`, `.delete().eq(…)`. Both have an `error` port (`try`/`catch (_)`, then `return`); invalid JSON data takes it too. `http` is not added unless a REST connection exists.


## Functions
`ProjectDocument.functions` hold Dart bodies written in the studio (Logic tab or the action's *Write function body*). A `call` action is matched to a definition **by name**. Each called function is exported as `void name(WidgetRef ref, [value,] arg1…) { <body> }` into the actions file of its *home*: the feature of the only screen that calls it, or `shared_actions.dart` when several screens or a component do (`functionHomes`, derived from usage). Without a definition it is a `// TODO: implement name` stub. The body is re-indented, not interpreted; the studio only checks that brackets and strings balance. A defined function nobody calls goes to `shared_actions.dart` (info diagnostic `codegen/function-unused`) so no body is lost. `imports` are added to the file; a state file is imported only when the body mentions one of its providers; `package:` imports add `<pkg>: any` to the pubspec and the manifest. Flutter floor: any function (they take `WidgetRef`) means Riverpod, so Flutter 3.32.

`ProjectDocument.dependencies` (`{ name, version }`, schema + Zod, validated: package-name syntax, pubspec constraint syntax, unique, not a managed package) are written into `pubspec.yaml` `dependencies:` sorted with the packages the export needs (flow blocks, function imports). A declared constraint wins over the `any` the export would use for the same package. Commands: `setDependency` (add or change, coalesced per package), `removeDependency`.

`FunctionDefinition.params` (`{ name, type }`, max 6, lowerCamelCase, not `ref`/`value`/`context`), `returns` (`string|int|double|bool|void`) and `doc` declare a signature. When `params` is set it **replaces the inferred** one: the actions file declares `returns name(WidgetRef ref, <declared params>)` (after the event `value` parameter for widget events), with the description as `///` lines, also for a function nobody calls; a body that is only comments gets the type's default `return` so it compiles. Each call site is checked (`codegen/call-arguments`: count or type mismatch, int widens to double; `codegen/call-result`: the result saved by a flow step does not match `returns`). Without `params`, the signature is inferred from the call sites as before.

`ProjectDocument.customWidgets` (`{ id, name, props: [{ key, label?, type, default? }], imports?, body, doc? }`) are widgets written in Dart. `type` is `string | int | double | bool | color | widget`; names are UpperCamelCase and cannot be a Flutter/studio widget name; keys are lowerCamelCase and not reserved. Each exports `lib/shared/widgets/custom/<snake_name>.dart`: a `StatelessWidget` whose constructor has `super.key` and one parameter per prop (defaults from `default`, else `''`/`0`/`false`/`Color(0xFF000000)`, `const SizedBox.shrink()` for widget props), final fields, and `Widget build(BuildContext context) { <body> }`. Imports are written at the top; their packages are added to `pubspec.yaml`. An instance is a `CustomWidget` node (`props: { widgetId, values }`); its widget props are `SlotContent` children (one per prop, at most one widget each) and become named arguments: `Name(title: 'Yo', content: Text('x'))`. Only the values an instance sets are passed.

## State (Riverpod)
Variables become `lib/shared/state/app_state.dart (screen-scope ones in `lib/features/<screen>/application/<screen>_state.dart`)` (only when variables exist): `class EmailNotifier extends Notifier<String> { build() => <initial>; void set(String value) => state = value; }` and `final emailProvider = NotifierProvider<EmailNotifier, String>(EmailNotifier.new);` (`NotifierProvider.autoDispose` for screen scope: it resets when the screen leaves the tree). A screen/component file that reads or writes state is a `ConsumerWidget` (`build(BuildContext context, WidgetRef ref)`) and imports `flutter_riverpod` and `../state/app_state.dart`; others stay `StatelessWidget`.

**Persisted variables** (`persist: true`, global only): `lib/shared/state/persistence.dart` holds `Persistence` (`flutter_secure_storage`: `load()` reads everything once, typed `read*` with the initial value as fallback, `write` writes through). The notifier's `build()` is `Persistence.readString('state.<name>', <initial>)` and `set` also calls `Persistence.write`. `lib/main.dart` becomes `Future<void> main() async { WidgetsFlutterBinding.ensureInitialized(); await Persistence.load(); runApp(const App()); }` so guards and the first frame already see the saved values. Android needs `minSdkVersion 23` (the package's requirement).
- Display `{{state.x}}` → `'…${ref.watch(xProvider)}…'`. `set` → `ref.read(xProvider.notifier).set(<literal>)`. Variable call argument → `ref.read(xProvider)` (stub parameter typed by the variable: `void onLogin(String arg1, bool arg2)`).
- Bound `Checkbox`/`Switch`/`Slider`: `value: ref.watch(p)` and `onChanged: (value) { ref.read(p.notifier).set(value); <own action>; }` (a Slider value is `.clamp(min, max).toDouble()`; an initial outside the range is a `codegen/state-range` warning). Bound `RadioGroup`: `groupValue: <String>[…].elementAtOrNull(ref.watch(p))`, `set(<String>[…].indexOf(value))`. Bound `TextField` is exported as `TextFormField(initialValue: ref.read(p), onChanged: …)` (keeps the text across rebuilds without a controller; `onSubmitted` becomes `onFieldSubmitted`); resetting a field from an action is not supported yet.
- `App` (`lib/app.dart`) wraps `MaterialApp` in `ProviderScope`, so `runApp(const App())` is unchanged. The pubspec adds `flutter_riverpod: ^3.0.0` and the SDK floor becomes Dart 3.8 (Flutter 3.32); the manifest lists the package. The DartPad preview loosens it to `flutter_riverpod: any` (DartPad ships its own 3.x).

## Preview source
**DartPad preview.** The new DartPad only lets an embedding page replace `main.dart` (`postMessage`), keeping its own default `pubspec.yaml`, so `go_router` is "not a dependency" and the run fails. The preview therefore loads the real project: `src/features/code/PreviewDialog.tsx` builds a tar (`tar.ts`) of `pubspec.yaml` + `lib/**` (project mode, `buildPreviewSource().files`), POSTs it to `/api/preview` (in-memory, 15 min, ≤ 4 MB) and opens `https://dartpad.dev/?embed=true&url=<origin>/api/preview?id=…`. A `data:` URL does not fit (dartpad.dev answers "URI Too Long"). `previewPubspec` keeps only `dependencies` with unconstrained versions (`go_router: any`: DartPad resolves offline from its own package set, currently go_router 18), drops dev dependencies and raises the SDK floor to 3.8 (DartPad's own `main.dart` wrapper uses `catch (_, _)`, compiled with the project's language version). "Copy source" still gives the merged single file (`preview-source.ts` merges the project-mode files into one `main.dart`; go_router is on DartPad's package list): imports hoisted and deduplicated, relative imports removed, `_rowsN` renamed per file, `void main() => runApp(const App());`. `generateDart(doc, { previewAssets })` embeds images as `Image.memory(base64Decode('…'))` (and exports `Placeholder()` for assets without bytes). The merged file of the showcase is compile-checked with the real SDK (`PREVIEW_FILE=… vitest run src/core/codegen/export-showcase.test.ts`).

## Routes with parameters, nesting, RadioGroup
`screen.route` may hold `:param` segments: the screen class gets `required this.param` String fields and the router builder `ProductScreen(id: state.pathParameters['id']!)`; `{{param}}` placeholders read them (`$id`). `navigate.params` fills the segments (`context.push('/product/42')`; list-item `{{field}}` values become `${Uri.encodeComponent(_rows1[index]['name']!)}`; `codegen/missing-route-param` when one is empty). Screens whose path is a prefix-extension of another's nest under it with a relative path. `RadioGroup` → `RadioGroup<String>(groupValue:, onChanged:, child: Column(children: [RadioListTile<String>(value:, title:)…]))`; using it raises `minFlutterVersion` to 3.32 and the pubspec Dart floor to 3.8.

## Named slots
`component.slots: [{ key, nodeId }]` add one constructor parameter per slot, named after the key (`final Widget? footer;` for a single-child node, `final List<Widget> actions;` with `const []` for a list node); the node uses `footer ?? <own>` / `[<own>…, ...actions]` / `children: actions`. An instance holds one `SlotContent { slot }` child per filled slot and calls `Name(footer: …, actions: […])`. Content for a slot the component lost is `codegen/missing-slot`.

## Action parameters
`action` is an exposable control: the parameter is a nullable callback typed from the widget (`ACTION_SIGNATURE`: `VoidCallback?`, `ValueChanged<bool?>?`, `ValueChanged<String>?`, `ValueChanged<double>?`) without default; the body uses `param ?? (<definition action>)`; instances pass a closure/tear-off built from the override. Parameter names never collide with action stub names.

## Scaffold extras, gradients, arguments
`appBar.tabs` → `AppBar(bottom: TabBar(tabs: [Tab(text:, icon:)], isScrollable:, onTap: (index) => …))` inside `DefaultTabController(length:, child: Scaffold(…))`. `endDrawer` → `Scaffold(endDrawer:)`. `bottomAppBar` → `BottomAppBar(shape: CircularNotchedRectangle(), notchMargin: 6, child: Row(spaceAround, IconButtons))` in `bottomNavigationBar` (never together with `bottomNav`); FAB `*Docked` → `FloatingActionButtonLocation.centerDocked/endDocked`. Gradients: `kind: radial` → `RadialGradient(center:, radius:)`, `sweep` → `SweepGradient(center:)`; `borderSides` → `Border(top:, right:, bottom:, left:)`. A `call` action with `args` becomes a closure `(value) => name(value, 'a', 2, true)` and a typed stub (`void name(double value, String arg1, int arg2, bool arg3)`).

## More widgets, tap and routes
`ListTile(leading:, title:, subtitle:, trailing:, dense:, enabled:, onTap:)`, `Slider(value:, onChanged:, min:, max:, divisions:, activeColor:)` (stub signature `(double value)`). `onTap` on Container/Text/Image/Icon/Card → `GestureDetector(onTap:, child:)`. `screen.route` replaces the derived go_router path; the first screen's path is `initialLocation`.

## Lists with data
`ListView`/`GridView` with `props.data` (`{ fields, rows }`) use their first child as the item template: `ListView.builder(itemCount: _rows1.length, itemBuilder: (context, index) => …)`, `ListView.separated` with `itemSpacing`, `GridView.builder(gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(…))`. `{{field}}` in `Text.text`, `Button.label` and `Image.url` becomes `'${_rows1[index]['field']}'`; nested templates use `index2`, `_rows2`… Rows are emitted as a private file-level `const`. Diagnostics: `codegen/unknown-field`, `codegen/extra-template-children`, `codegen/missing-template`.

## Project mode
`generateDart(doc, { project: true })` (used by the code panel and the zip) adds `pubspec.yaml` (package name from the project name, SDK floor 3.6 or 3.0 with `spacing: sizedBox`, `go_router ^14.6.0` when routing is used, `assets/images/` when images are used, `flutter_test`, `flutter_lints`), `lib/main.dart`, `lib/app.dart` (always) and a lenient `test/widget_test.dart`. `pnpm flutter:check` verifies this with the real SDK: export, `flutter create .`, `pub get`, `analyze`, smoke test.
**Routing.** `doc.routing` changes the router file. With no guard it stays `final GoRouter appRouter = GoRouter(...)`, plus `errorBuilder: (context, state) => const <NotFoundScreen>()`. With guards it becomes `final routerProvider = Provider<GoRouter>((ref) { ... })`: a `ValueNotifier` `refreshListenable` bumped by `ref.listen(<variable>Provider, ...)` for every variable a guard reads, and `redirect: (context, state) { final path = state.fullPath; if (path == null) return null; if (path != '/login' && !{...}.contains(path) && (ref.read(isLoggedInProvider) == false)) return '/login'; ... return null; }` (one `if` per guard, in order; `fullPath` is the route pattern, so `/product/:id` matches). `App` then reads `routerConfig: ref.watch(routerProvider)` under a `Consumer` inside the `ProviderScope`. The error screen is set in `lib/main.dart`: `if (kReleaseMode) ErrorWidget.builder = (FlutterErrorDetails details) => const <ErrorScreen>();`.

## Content slots and variants
A component with `slotNodeId` gets `final Widget? child` (single-child node: `child: child ?? <default>`) or `final List<Widget> children` (`children: [<own>, ...children]`). Instances emit their own widgets as `child:`/`children:` after the parameters. Each `variants[]` entry becomes `const Name.key({...})` with that variant's values as defaults; an instance with `variant` calls it. `child`, `children`, `key` are reserved parameter names.

## Images and assets
`Image` exports `Image.asset('assets/images/<snake_name>.<ext>', fit:, width:, height:, semanticLabel:)` (or `Image.network(url, …)`), wrapped in `ClipRRect` when it has a radius. With no source, or a missing asset, it exports `Placeholder(...)` and a diagnostic (`codegen/image-no-source`, `codegen/missing-asset`). `generateDart` stays pure: it returns `assets: [{ assetId, path, mimeType }]` and the UI adds the stored bytes at those paths when it builds the zip. The manifest lists used assets and the README explains the pubspec entry.

## Color roles
A `{ role }` color exports `Theme.of(context).colorScheme.<role>`. Where Dart needs a constant (theme text-style tokens, component parameter defaults) a role is a `codegen/role-in-const` error; the editor refuses to create such a state.

## Screen scaffold
`screen.scaffold` becomes `Scaffold(backgroundColor:, appBar: AppBar(...), drawer: Drawer(ListView(DrawerHeader, ListTile…)), body: SafeArea(...), floatingActionButton: FloatingActionButton[.extended](...), floatingActionButtonLocation:, bottomNavigationBar: NavigationBar(...))`. Navigation bar taps are `(index) => <VoidCallback?>[...][index]?.call()`; drawer items run `Navigator.of(context).pop();` before their action. Actions follow the rules above, so chrome that calls functions adds stubs to `app_actions.dart`. A screen without scaffold keeps `Scaffold(body: SafeArea(...))`.
  - **Screen body and status bar.** The root is whatever the screen's root widget is (`Column`, `ListView`, `SingleChildScrollView(child: Column(...))`, `Stack`, `Center`). `scaffold.safeArea` becomes `SafeArea(top: false, bottom: false, ...)` for the edges it opts out of. `scaffold.statusBar` wraps the `Scaffold` (and the tab controller) in `AnnotatedRegion<SystemUiOverlayStyle>(value: SystemUiOverlayStyle(statusBarIconBrightness, statusBarBrightness, statusBarColor))` when the icons are not `auto` or a color is set; `dark` icons export `statusBarIconBrightness: Brightness.dark` and `statusBarBrightness: Brightness.light` (iOS names the page brightness). The file imports `package:flutter/services.dart`.
  - **On load.** A non-empty `scaffold.onLoad` makes the screen `ConsumerStatefulWidget` + `_<Screen>State`: `initState` calls `WidgetsBinding.instance.addPostFrameCallback((_) { if (mounted) _flowN(context, ref); })`; `build` aliases the route parameters it uses (`final id = widget.id;`); flow methods live in the State.
  - **Screen events.** `onDispose`, `onResume`, `onPause` and `onRefresh` also make the screen stateful. `onResume`/`onPause`: the State adds `with WidgetsBindingObserver`, `initState` calls `WidgetsBinding.instance.addObserver(this)`, `dispose` removes it; `didChangeAppLifecycleState` runs the pause flow once on `paused`/`inactive` and the resume flow once on `resumed` (a `_inBackground` flag pairs them), guarded by `mounted`. `onDispose`: `dispose()` calls the flow (`_flowN(ref)`) before `super.dispose()`; only synchronous steps without `BuildContext` are allowed (`disposeFlowError`, enforced in `setScaffoldPart`), and a flow that still needs `context` or is async is not exported (error diagnostic `codegen/dispose-flow`). `onRefresh`: the body becomes `RefreshIndicator(onRefresh: () => _flowN(context, ref), child: <body>)` for an async flow, `() async => _flowN(ref)` otherwise; a body that is not a `ListView`/`SingleChildScrollView` gets the warning `codegen/refresh-not-scrollable` (the indicator never triggers on non-scrollable content).
  - **Placeholders in flow texts.** Snackbar, dialog and sheet texts, and typed text operands, interpolate `{{state.x}}` (`${ref.read(xProvider)}`), `{{out.name}}` (`${name}`, the result of an earlier call/HTTP step; a result used only in a text is still kept; an unknown one exports as written with a warning) and `{{event}}` (the event value).
  - **JSON.** `json` variables are `Notifier<Object?>` initialised with `jsonDecode('<text>')`. Flows: `parseJson` → `set(jsonDecode(text))` (in `try/catch` when it has an error branch); `jsonGet` → `final jsonN = jsonIntAt(ref.read(v), 'a.b'); if (jsonN != null) {…set(jsonN)}`. Helpers live in `lib/shared/utils/json_path.dart` (`jsonAt`, `jsonStringAt/IntAt/DoubleAt/BoolAt`, `jsonRows`), emitted only when used. A list with `data.source` becomes `Consumer(builder: (context, ref, _) { final rowsN = jsonRows(ref.watch(v), 'path', const {field: path}); return ListView.builder(itemCount: rowsN.length, …); })`.

## Routing and app theme
- **Routes (go_router).** When the project has more than one screen or any navigation action, `lib/core/router/app_router.dart` exports `final GoRouter appRouter` with one `GoRoute` per screen: the first screen is `/`, the others `/<file name without _screen>` (suffixed with a number on collision). The manifest lists `routes` and adds `go_router` to `dependencies.packages`.
- **App theme.** `theme.app` (`seedColor`, `themeMode`, `useMaterial3`, optional `fontFamily`) generates `lib/core/theme/app_theme.dart` (`AppTheme.light()`/`dark()` using `ColorScheme.fromSeed`, plus `themeMode`).
  - **Modes.** `AppTheme.light()` is `ColorScheme.fromSeed(seedColor, light)` and `dark()` uses `darkSeedColor` when set, each followed by `.copyWith(<role overrides>)`. With `themeModeVariableId` the `App` widget wraps `MaterialApp` in a `Consumer` and sets `themeMode: ref.watch(<variable>) ? ThemeMode.dark : ThemeMode.light`.
  - **Themed tokens.** A color token with `darkValue` is emitted as `static Color name(BuildContext context) => Theme.of(context).brightness == Brightness.dark ? <dark> : <light>;` in `AppColors` and referenced as `AppColors.name(context)` (a non-constant, like a color role; an error diagnostic where Dart needs a constant).
- **App widget.** `lib/app.dart` (`class App`) is generated when a router or an app theme exists: `MaterialApp.router(routerConfig: appRouter, ...)`, or `MaterialApp(home: ...)` for one screen. Start it with `runApp(const App());`.
- Color/text tokens (`AppColors`, `AppTextStyles`) are independent of the app theme.

## Safety and correctness
- Escape Dart strings correctly.
- Do not interpolate arbitrary values as raw Dart source.
- Use typed serializers for colors, EdgeInsets, alignment, enums, and assets.
- Add golden tests for representative documents.
