# User Guide

Flutter UI Studio runs entirely in your browser. Projects are stored locally (IndexedDB); nothing is uploaded.

## 1. Create a screen
1. Open the app. A project with one empty screen is created (or your last project is restored).
2. Rename the project in the toolbar. Use **Projects** to create, open, delete or import projects.
3. Pick a device in the toolbar (changes the screen size) and use zoom/fit to frame it.
   The canvas shows the real hardware per preset: iPhone 15 (Dynamic Island, side buttons), iPhone SE (Home button, thick bezels), Pixel 8 and Galaxy S (punch-hole camera, gesture bar), with a drawn status bar.
4. Use the **Screens** tab to add, rename (double-click), duplicate or delete screens.

## 2. Add widgets
- **Layers** live in the right dock, above the Inspector, so they stay visible while you use the **Widgets** tab on the left. **Drag** a widget from the **Widgets** tab onto the canvas **or onto a layer row** (top/bottom edge = before/after, middle = inside; empty space below the rows = end of the screen). The target highlights green (valid) or red (invalid) and the cursor label says why.
- Dropping on a container adds inside it; dropping on a leaf widget adds after it.
- **Move a widget:** drag it on the canvas, or drag its row in **Layers**. In Layers the row's top/bottom edge inserts before/after it (green line), its middle drops inside (green row). On the canvas the outer ~14px of a widget are its before/after edges; the middle drops inside a container, or after a leaf.
- **Drag a component** from the **Components** tab onto the canvas to insert an instance, including inside a container. Screen roots and locked widgets cannot be dragged; moving a widget into itself or its descendants, or a component into itself, is refused with the reason in the label.
- **Keyboard / no drag:** select a widget (canvas or Layers) and press the **+** button next to a library item. The widget goes inside the selected container, or after the selected widget.

## 3. Select and edit
- Click a widget on the canvas, or a row in **Layers**: both stay in sync with the **Inspector**.
- The inspector only shows properties of the selected widget. Optional properties show **+ Set …** and can be cleared with ×. Invalid values show an inline error and are never applied.
- In **Layers**: rename (double-click or F2), hide, lock, move up/down, duplicate, delete. Hidden/locked are editor-only and never appear in the exported code.

## 4. Theme tokens
The **Theme** tab holds color and text-style tokens. Apply them from the inspector (color source dropdown, “Text style”). Changing a token updates every widget using it. A token that is still used cannot be deleted.

## 4b. Reusable components
- Select a widget and press **Make component** (Inspector) or **From selection** (Components tab). The widget moves into a component and an *instance* takes its place.
- **Edit component** opens the definition on the canvas (banner at the top, **Back to screen** to leave). Every instance updates when you change it.
- To make it configurable, select a widget inside the component and press the ◆ button next to a property (text, number, size, color, spacing or on/off). That property becomes a **parameter**; name it in the Components tab.
- Select an instance to set its parameters. Changed values are marked •; × resets one, **Reset overrides** resets all, **Detach** turns the instance into plain widgets.
- A component cannot contain itself (directly or through other components). A component that is still used cannot be deleted.
- Export: each component becomes a Dart widget class in `lib/shared/widgets/`; parameters become typed constructor arguments with the component's values as defaults.

## 4c. Actions (navigation, functions)
- Select a Button, IconButton, Checkbox, Switch or TextField. In the Inspector, **Behavior → + Set on press / on change**.
- **Go to screen** (push keeps the back button, replace swaps the screen), **Go back**, or **Call function** (a lowerCamelCase name such as `onLogin`).
- Export: navigation uses **go_router** (`context.push('/details')`, `context.pop()`); the first screen is `/`; each function name becomes an empty stub in `lib/actions/app_actions.dart` for you to implement. Re-exporting regenerates that file.
- Deleting a screen clears the navigation actions that pointed to it (undo brings both back). Checkbox, Switch and TextField only accept **Call function**.
- Actions are not component parameters (yet): they live on the widget inside the component definition.

## 4c-quater. Action flows (a node graph)
Select a widget → its action (On press, On change…) → **Flow (several steps)**, or **Open in flow editor** on an existing action. The editor opens full screen like n8n: a canvas (drag to pan, wheel to zoom, mini-map) with a **Start** node (the event) and the nodes you add.
- **Name the flow**: type a name in the **Flow** field of the header (it shows on the action's *Edit flow* button, and the exported method is named after it: `Login user` → `_loginUser`). Empty it to remove the name.
- **Add nodes**: **drag** a node from the list on the left onto the canvas (it lands where you drop it, unlinked until you connect it), or click it to add it after the selected node (or at the end of the flow); the **+** under any free port picks the next node. Nodes: **Update variable**, **Call function**, **Condition (if / else)**, **Repeat**, **While**, **Navigate**, **Go back**, **Show snackbar**, **Wait**, **Stop the flow**, plus **Show dialog** (confirmed / cancelled branches), **Show bottom sheet**, **HTTP request** (response and status saved for later steps), **Local storage** (save / load / remove), **Open URL**, **Copy to clipboard**, **Share** and **Haptic feedback**. The list on the left is grouped: Logic, Data, Screen, Network, Device.
- **Link**: drag from a port (the dot under a node) to another node. Ports: *next*, *✓ true* / *✗ false* on a condition, *body* on loops, *✗ error* on a call you wait for. *next* of a condition or loop runs after its branches (that is the merge). Select a link and press Delete to remove it; Delete on a node removes it and keeps the chain.
- **Settings**: click a node; the right panel edits it (variable and operation, function and arguments, condition builder with *all / any* and *not*, screen, message, delay…). A value can be a fixed value, a variable, the **event value** (only on widgets that have one) or the **result of an earlier call** (set *Save the result as* on the call).
- A node not connected to Start is greyed and is not exported. Positions are saved; every edit is undoable. Press **Preview** to run it in real Flutter. The flow is exported as a readable private method of the screen.

## 4c-ter. Functions: write the code behind an action
A **Call function** action runs a Dart function. Select the button, open its action and press **Write function body** (or use Left dock → **Logic** → **Functions**). The editor shows the exact signature, e.g. `void onLogin(WidgetRef ref, String arg1)`: `ref` reads and writes state (`ref.read(statusProvider.notifier).set('ok')`), `value` is the widget's event value when it has one, `arg1…` are the action's arguments. Valid edits save as you type; the studio only checks that brackets and strings balance, so use **Preview** to see real Dart errors. **Imports** (`package:http/http.dart`) are added to the file and the pubspec.
The body is part of your project: it survives export and import. It exports to `lib/features/<screen>/application/<screen>_actions.dart` (the screen that calls it) or `lib/shared/actions/shared_actions.dart` (several screens, or a component). Renaming a function in the Functions list renames every call.

## 4c-bis. State: variables and bindings
Left dock → **Logic** groups the variables by scope: **Global** (the whole app), **By screen** (one group per screen: only that screen uses them, they reset when it closes) and **By component** (one group per component: each instance of the component has its own copy). Every group has its own **Add** (name, type Text/Integer/Decimal/Yes-No, initial value); a variable's *Scope* menu moves it to another group; groups collapse. Then:

**Keep between launches.** A global variable has a *Keep between launches (secure storage)* switch: its value is saved on the device with `flutter_secure_storage` (Keychain / Keystore, encrypted) and restored before the app starts, so a token or a "logged in" flag survives a restart. Only global variables can be kept (screen and component variables reset by design). In a flow, the **Local storage** block can use *Secure storage* (default) or plain preferences; secure values are stored as text and parsed back when loaded into a number or yes/no variable.
- **Bind a form widget**: select a TextField, Checkbox, Switch, Slider or RadioGroup → Behavior → **Bind to** → pick a variable of the right type. The widget now reads and writes it.
- **Show a value**: write `{{state.name}}` in a Text or a Button label.
- **Use it in actions**: a button's action **Set variable** writes a value; **Call function** arguments can be **Variable** (the current value when the button is pressed): `onLogin(email, password)`.
The canvas shows initial values only; press **Preview** to run the real app (typing, toggles and buttons update the state). Variables export as Riverpod providers in `lib/state/app_state.dart`. A screen-scope variable can only be used in that screen and resets when you leave it; reusable components can only use app-scope variables.

## 4d. App theme and routes
- **Theme tab → Add app theme**: pick a *seed color*, *theme mode* (system/light/dark), Material 3 and an optional font family. Export generates `ColorScheme.fromSeed` light and dark themes in `lib/theme/app_theme.dart`. The canvas previews it: buttons, switches, cards, bars and the page background follow `ColorScheme.fromSeed` (dark mode previews the dark scheme; "system" previews as light). Without an app theme the canvas keeps the Material baseline palette.
  - **Light and Dark**: under the theme, each mode has its own section. Dark uses the light seed unless you tick *Own seed color*; in either mode you can **override single color roles** (primary, surface, …) with a color picker (exported as `ColorScheme.fromSeed(...).copyWith(...)`). The **sun/moon button in the toolbar** switches the canvas between light and dark so you can design both; it defaults to the theme mode.
  - **Colors that follow the theme**: every color property already offers *Theme: primary / onPrimary / …*. For your own colors (a `card` or `success` color), tick **Different in dark** on a token in *Theme → Colors* and pick its dark color: widgets using it change with the theme (exported as `AppColors.card(context)`, which reads the brightness). A token with a dark value cannot be used in a theme text style (those are constants).
  - **Switch at run time**: *Theme → Switch at run time* takes a global yes/no variable; when it is true the app shows the dark theme. Bind a Switch to it or flip it from a flow, and tick *Keep between launches* on the variable to remember the choice.
- Several screens (or any navigation action) export a `go_router` setup in `lib/router/app_router.dart`; run `flutter pub add go_router` and start the app with `runApp(const App());` (`lib/app.dart`).
- The library groups (Basic, Layout, Scroll) collapse with their header.

## 4e. App bar, bottom navigation, floating button, drawer
- Click an empty spot of the canvas (or **Screen** in the Inspector header) so no widget is selected: the Inspector shows the **screen** settings.
- Add any of: **App bar** (title, center, back/menu button, colors, elevation, up to 4 action icons), **Bottom navigation** (2–5 items, selected index), **Floating action button** (icon, optional label = extended, start/center), **Drawer** (title and items). Each action icon / item can run an action (go to screen, go back, call function). Optional fields use **+ Set …** and × like widget properties.
- **Screen body**: the first widget of a screen is no longer always a Column. With nothing selected, *Body* in the Screen inspector switches the root between **Column**, **List**, **Scroll view** (a Column inside a `SingleChildScrollView`), **Stack** and **Center**, keeping your widgets; it refuses (and changes nothing) when a widget cannot live in the new root, e.g. `Expanded` in a Stack. Any widget can also be wrapped from the inspector header: **Wrap in…** Padding, Center, Container, SizedBox, Card, Expanded or Scroll view (works on a screen root too).
- **Status bar and safe area** (Screen inspector): *Status bar* sets the icon brightness (automatic / dark / light) and the Android bar color (exported as `AnnotatedRegion<SystemUiOverlayStyle>`; the iOS brightness is derived from it); *Safe area* lets the content run under the status bar and/or the home indicator (`SafeArea(top:, bottom:)`). The canvas draws the bar with your icon color and fill, and the content moves under it. An app bar or bottom bar always keeps its own safe area.
- **On load** (Screen inspector): a flow that runs once when the screen opens, in the same node editor (no event value there). Use it to fetch data, restore a saved session from secure storage, or set a variable. Exported as a `ConsumerStatefulWidget` whose `initState` schedules the flow after the first frame (`if (mounted) _flow1(context, ref)`); route parameters are read through `widget`. An empty flow exports nothing.
- **JSON and API data**: a variable can be of type **JSON** (initial value is JSON text: `null`, `[]`, `{"a": 1}`; global/screen/component, but not kept between launches). In a flow, **Parse JSON** decodes text (e.g. an HTTP response) into a JSON variable (bad text takes the *error* port) and **Get from JSON** reads the value at a path (`data.user.name`, `items[0].id`) into a text/number/yes-no variable (kept as is when the path is missing). A **ListView/GridView** *Rows from* can be *JSON variable*: pick the variable, the path of the list inside it, and the path of each `{{field}}` inside one item; the canvas keeps showing the sample rows, the exported app builds the list from the variable (rebuilds when it changes). Typical: On load → HTTP GET → Parse JSON → list. JSON variables cannot be used as plain values or bound to widgets.
- **Forms**: a **TextField** bound to a variable (*Bind to*) now follows it both ways: typing updates the variable, and a flow that sets or resets the variable changes the text shown (clear a field = *Update variable → Reset*). Its **Validation** group sets rules: *Required*, *Min length*, *Must be an email* and an optional *Error message*; errors show while the user types (after the first edit). The **Validate form** block (Logic group) checks every field of the screen: “✓ valid” continues, “✗ invalid” shows the messages and runs its own branch. It works on screens only; the screen then keeps a `Form` key and becomes a stateful widget.
- The canvas draws them around the content and shrinks the space available to widgets (56 px app bar, 80 px navigation bar). Export: they become `Scaffold(appBar:, drawer:, floatingActionButton:, bottomNavigationBar:)` with `AppBar`, `Drawer`, `FloatingActionButton(.extended)` and the Material 3 `NavigationBar`. Drawer items close the drawer before running their action.
- Deleting a screen clears chrome actions that navigated to it. Screen chrome is per screen (not in components).

## 4f. Icons
- Every icon property opens a **floating** picker (it is not clipped by the panel). Every icon property (Icon, IconButton, Button icon, TextField prefix/suffix, app bar, navigation, FAB, drawer) shows a **searchable grid** of 178 Material icons; type part of a name (`cart`, `arrow`). The canvas shows Lucide look-alikes; the export uses the real `Icons.<name>`.
- Icon properties: `Icon`/`IconButton` size and color; `Button` icon size/color; `TextField` prefix/suffix color; app bar actions icon color/size; navigation and drawer items icon color/size; FAB icon size; bottom navigation items can show a different **selected icon**.
- **App bar and drawer titles are `Text`s** with a **Title style**: pick a theme text style and/or set size, weight, italic, color, font, letter spacing, decoration.
- Drop-downs use shadcn/ui `Select` (Radix) components.

## 4i. Content slots and variants
- **Several slots** (header, footer, actions…): while editing a component, select a container and press **Slot… → Named slot**, type a lowerCamelCase name (`header`), **Add**. The slot shows in Layers as `slot: header` and is outlined in green. In an instance, **Content** lists each slot; **Add** creates its content block (a `Slot · header` row in Layers) and you drop widgets onto that row. A slot without content keeps the component's own default content. Named slots become constructor parameters (`header`, `footer`); a slot cannot share a name with a parameter, `key`, `child` or `children`, and cannot be removed or deleted while instances fill it.
- **Content slot** (a component that wraps other widgets, like a card or a frame): edit the component, select a Column, Row, Stack, Wrap, Container, Padding, Card, Center… and press **Use as slot** (green dashed outline, `slot` badge in Layers). Instances then accept widgets dragged onto them (canvas or Layers); they show after the component's own children in the slot. Exported as a `child`/`children` constructor parameter. A slot that instances fill cannot be deleted or cleared.
- **Variants** (Components tab → select a component → Variants): a named preset of parameter values (e.g. Danger, Compact). Instances pick one in the Inspector (*Variant*); values changed on the instance still win. Exported as named constructors (`ProductCard.danger()`). Variant values must be constants: no theme color roles.

## 4g. Theme color roles
Every color property has a **source** list: *Custom color*, your *Tokens*, or **Theme: primary / onPrimary / surface / …** (Material 3 `ColorScheme` roles). A role follows the app theme (seed color, light/dark) on the canvas and exports as `Theme.of(context).colorScheme.<role>`. Roles cannot be used in theme text styles or as a component parameter's default (Dart needs a constant there); use a custom color or token instead.

## Actions as component parameters
In a component, select a widget that has an action (Button *On press*, Switch *On change*, ListTile *On tap*, …) and press ◆ next to it: the action becomes a parameter. Each instance can then set its own action (go to screen, go back, call a function) in the Inspector; if it sets none, the component's own action runs. Exported as a nullable callback (`final VoidCallback? onBuy;`, `ValueChanged<double>?` for sliders…) used as `onPressed: onBuy ?? (<component action>)`. A parameter whose name equals an action function gets a numeric suffix so it never shadows that function. Variants cannot set action parameters (Dart needs a constant there).

## Run (local, hot reload)
When the studio runs on your own machine and Flutter is installed (on the `PATH`, or set `FLUTTER_BIN` in `.env.local`), the toolbar shows **Run**. It opens a panel that builds your exported project with your own Flutter SDK (`flutter run -d web-server`) and shows the running app; the first run creates the web project and runs `pub get` (about a minute), and later changes are written within a second or so while the panel is open: edits to a screen's widgets are applied by **hot reload** (the screen, scroll position and state stay), anything else (router, variables, actions, `main`) by **hot restart**, and a reload Flutter refuses falls back to a restart. The phone is drawn like the canvas (device skin, status bar, home indicator, the same insets so `SafeArea` matches), the app opens on the **screen you are editing** (a route with parameters gets the value `1`) and uses the canvas's **light/dark** preview. All packages work (`http`, `flutter_secure_storage`, …). *Log* shows Flutter's output (compile errors), *Restart* rebuilds from scratch, closing the panel stops Flutter. The project lives in a temp folder; nothing is written to your own folders. **On a hosted studio** (not your own machine) the studio cannot run Flutter, so **Run** asks you to connect a runner. It is one file that needs nothing but the Dart that ships with Flutter: in a terminal run `curl -O https://<studio>/flutter-ui-studio-runner.dart` then `dart flutter-ui-studio-runner.dart` (the panel shows the exact commands, with a Copy button). It listens on `127.0.0.1:4455` only and prints a **pairing code**; paste the code in the Run panel once (it is remembered in this browser, *Unpair* forgets it). Chrome, Edge and Firefox let an online page reach your own computer; Safari does not, so use **DartPad** there (also the choice when you cannot install anything). The runner refuses requests without the code, and the studio's own `/api/run` refuses anything that is not localhost, because both run commands. Env: `RUNNER_PORT`, `RUNNER_TOKEN` (fixed code), `FLUTTER_BIN`. From the repo, `pnpm runner` starts the same file. Want a standalone executable? `dart compile exe public/flutter-ui-studio-runner.dart`.

## Preview with real Flutter

Toolbar → **Preview** opens DartPad (dartpad.dev) inside the editor with your whole project (pubspec + `lib/`, loaded from the editor's own server); press **Run** there. Stored images up to 256 KB are embedded (larger ones show as placeholders and are listed). It needs internet and runs the *exported* code, so it shows exactly what Flutter renders, unlike the approximate canvas. **Copy source** copies the merged file if you prefer to paste it into DartPad yourself.

## Route parameters and nested routes
- A screen route may contain `:param` segments: `/product/:id`. The screen receives them as required `String` fields; use **`{{id}}`** in a Text, Button label, ListTile, RadioGroup option or Image URL of that screen (the canvas shows `‹id›`). The first screen (the app's start page) cannot have parameters.
- A **Go to screen** action to such a screen shows one input per parameter; values are percent-encoded at run time and may use `{{field}}` inside a list item (e.g. `id = {{name}}`). A missing value is a diagnostic.
- A screen whose route extends another screen's (`/settings` and `/settings/profile`) is exported **nested** (`routes: [GoRoute(path: 'profile', …)]`), so `context.go('/settings/profile')` builds the stack Settings → Profile.
- **RadioGroup** (Basic): 2–10 options, selected index, *On change* (receives the chosen text). Needs Flutter 3.32+; the export's minimum version and `pubspec.yaml` SDK constraint rise automatically.

## Tabs, end drawer, bottom app bar
In the screen inspector: **App bar → Tabs** (2–8 tabs with label, optional icon, *On tap*; *Scrollable tabs*), **End drawer** (like the drawer, on the right; its icon shows in the app bar), **Bottom app bar** (1–5 icon buttons, optional FAB *notch*; it replaces the bottom navigation) and FAB locations **End/Center, docked** (they need a bottom app bar). Tabs export as `TabBar` inside a `DefaultTabController`; a tab tap runs its action (the screen body is not switched: use tabs for navigation or app logic). Gradients can be **radial** or **sweep**, and containers get **side borders** (one border per side; not combinable with a radius or a circle, like in Flutter). **Call function** actions accept up to 4 literal arguments (text, number, yes/no) passed after the event value.

## ListTile, Slider, tap actions, routes
- **ListTile** (leading/trailing icon, title, subtitle, dense, *On tap*) and **Slider** (value, min, max, divisions, *On change*) are in the Basic group. Both need a bounded width: put them in a Column or wrap them in Expanded (a diagnostic says so when they sit in a Row). The Slider follows Flutter's rules (`min <= value <= max`).
- **On tap** is also available on Container, Text, Image, Icon and Card: the export wraps them in a `GestureDetector`.
- **Screen route**: Screens tab → select a screen → *Route* (`/login`, `/settings/profile`). Empty = derived from the name; the first screen is `/` unless you give it a path (then it is the router's `initialLocation`). No path parameters yet.
**Routing section** (Screens tab, below the list): *404 screen* is shown for a path no screen has (`errorBuilder`); *Error screen* replaces Flutter's red build-error widget in release builds. **Guards** protect screens: *Block while* uses the same condition builder as flows (only values and **global** variables), *Send to* picks the redirect screen, *Applies to* is every screen, only some, or every screen but some. The redirect screen itself is never blocked; guards are checked in list order and the first one that blocks wins. Typical "only when logged in": a global yes/no variable `isLoggedIn` marked *Keep between launches*, a guard `isLoggedIn is false` → Login for every screen, and a Sign in button whose flow sets the variable to true and goes to Home. Screens with route parameters (`/product/:id`) can be guarded but cannot be a redirect, 404 or error screen.

## Lists and grids with data
Select a ListView or GridView → **Data → + Set data**. Name the *fields* (`title, price`), then add rows. The widget's **first child is the item template**: it repeats once per row, and `{{title}}` in a Text, a Button label or an Image URL is replaced by the row's value (on the canvas and in the export). Other children are ignored (a diagnostic says so). Exported as `ListView.builder` (`ListView.separated` when item spacing is set) or `GridView.builder`, with the rows as a file-level constant (`const _rows1 = <Map<String, String>>[...]`). Values are sample data: replace the constant with your real list.

## Export as a Flutter project
Export → **Flutter files + images (.zip)** now contains a runnable project: `pubspec.yaml` (go_router, assets, flutter_test and flutter_lints as needed), `lib/main.dart`, `lib/app.dart`, `test/widget_test.dart`, the screens/widgets/theme/actions/router files and `assets/images/`. Unzip it, run `flutter create .` once in that folder (it adds the android/ios/web folders and keeps these files), then `flutter pub get` and `flutter run`.

## 4h. Images and assets
- **Assets tab → Import** (or drop files): PNG, JPEG, WebP or GIF up to 8 MB. Images stay in this browser (IndexedDB) and survive reloads; they are embedded in the project JSON export and restored on import.
- **Image widget**: pick an *Asset* or give a *URL*; set fit (cover, contain, fill, fitWidth, fitHeight, none, scaleDown), width/height (∞ fills the parent), radius and a description. With no source the canvas shows a crossed placeholder and the export a `Placeholder()` plus a diagnostic. Use **+** on an asset row, or drag the row onto the canvas / a layer row.
- An asset used by an Image cannot be deleted. Export → **Flutter files + images (.zip)** writes the Dart files and `assets/images/<name>.<ext>`; register the folder in `pubspec.yaml` (`flutter: assets: - assets/images/`) as the README says.

## 5. Undo / redo
Ctrl/⌘+Z and Ctrl/⌘+Shift+Z, or the toolbar buttons (tooltips name the action). Press `?` for all shortcuts.

## 6. Save, export, import
- Changes autosave about 0.8 s after you stop editing. The toolbar shows **Saved locally**, **Unsaved changes**, or **Save failed** (with Retry).
- **Export ▸ Dart files** downloads one `.dart` file per screen plus theme tokens, a manifest and a README. **Export ▸ Project JSON** downloads `<name>.flutter-ui-studio.json`.
- **Projects ▸ Import JSON…** validates the file first. Invalid files list their errors and change nothing. A valid file is imported as a **new** project after you confirm; it never overwrites an existing one.
- The bottom **Dart code** panel shows the generated code live; **Diagnostics** lists layout and export problems (click one to jump to the widget).

## Using the exported code
Copy `lib/` into a Flutter project (Flutter 3.27+, Dart 3). Screens are `StatelessWidget`s wrapped in `Scaffold` + `SafeArea`. Button handlers are empty `() {}` stubs.
