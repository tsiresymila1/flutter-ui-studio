# Editor Document Model

## Requirements
- JSON serializable and versioned.
- Stable IDs for screens, nodes, components, assets, and tokens.
- Supports parent/child hierarchy.
- Flutter widget semantics, not raw DOM semantics: one node type per Flutter widget (`Expanded`, `Positioned`, `Padding` are widgets, not props of their child).
- Editor metadata separated from Flutter properties.
- Props are typed per widget (discriminated union on `type`), never `Record<string, unknown>` in application code.
- Schema validated at import/load boundaries; no silent coercion or data loss.

## Document shape

```ts
export type ProjectDocument = {
  schemaVersion: 1;
  id: string;
  name: string;
  createdAt: string; // ISO 8601
  updatedAt: string;
  theme: ThemeDefinition;
  screens: ScreenDocument[];
  assets: AssetDefinition[];
  components: ComponentDefinition[];
};

export type ScreenDocument = {
  id: string;
  name: string;
  width: number;  // logical px, from device preset
  height: number;
  root: WidgetNode; // see "Screen root"
};
```

### Screen root
- `root` is an ordinary node (default: `Column`, `crossAxisAlignment: "stretch"`). It cannot be deleted, only replaced or reset (T008).
- The Scaffold/SafeArea wrapper is a **codegen** concern; it is not part of the document.

## Widget nodes

Every node shares a base; props and child rules depend on `type`.

```ts
type NodeBase = {
  id: string;
  children: WidgetNode[]; // order is meaningful; arity enforced per widget (see table)
  editor?: { name?: string; locked?: boolean; hidden?: boolean }; // never emitted to Dart
};

// One member per registry entry. Props types are inferred from the Zod schemas below.
export type WidgetNode =
  | (NodeBase & { type: "Text"; props: TextProps })
  | (NodeBase & { type: "Container"; props: ContainerProps })
  | (NodeBase & { type: "Row" | "Column"; props: FlexProps })
  | (NodeBase & { type: "Padding"; props: PaddingProps })
  // ...one line per widget in the tables below
  | (NodeBase & { type: "ComponentInstance"; props: ComponentInstanceProps });
```

Props types are **inferred** from per-widget Zod schemas (`z.infer`), so schema, type, and registry stay in sync.

### Shared value types

| Type | Shape | Notes |
|---|---|---|
| `Dimension` | `number \| "infinity"` | logical px; `"infinity"` → `double.infinity`. Finite values must be `>= 0`. |
| `EdgeInsets` | `{ top, right, bottom, left }` (numbers `>= 0`) | Canonical form. Codegen emits `.all`/`.symmetric`/`.only` when equal. |
| `ColorValue` | `{ hex: "#RRGGBB" \| "#AARRGGBB" } \| { tokenId: string }` | Token reference resolves against `theme.colors`; a node never copies a token's value. |
| `Alignment` | `"topLeft" \| "topCenter" \| "topRight" \| "centerLeft" \| "center" \| "centerRight" \| "bottomLeft" \| "bottomCenter" \| "bottomRight"` | |
| `TextStyleProps` | `{ fontSize?, fontWeight?: 100..900 step 100, fontStyle?, color?: ColorValue, height?, letterSpacing?, tokenId? }` | `tokenId` references `theme.textStyles`; explicit fields override the token. |
| `BoxDecoration` | `{ color?: ColorValue, border?: { width, color: ColorValue }, borderRadius?: number, boxShadow?: Shadow[] }` | Uniform radius/border only in MVP. |
| `Shadow` | `{ color: ColorValue, offsetX, offsetY, blurRadius, spreadRadius }` | |
| `AxisAlignment` | `"start" \| "center" \| "end" \| "spaceBetween" \| "spaceAround" \| "spaceEvenly"` (main); `"start" \| "center" \| "end" \| "stretch"` (cross) | Maps to `MainAxisAlignment`/`CrossAxisAlignment`. |

All prop schemas are `.strict()`: unknown keys on a known widget are a validation error, not silently dropped (see Validation).

### Widget catalog

Implementation status: `Text`, `Icon`, `Button`, `Container`, `Row`, `Column`, `Padding`, `SizedBox`, `Center`, `Align`, `Stack`, `Positioned`, `Expanded`, `Flexible`, `Spacer`, `Divider`, `IconButton`, `TextField`, `Checkbox`, `Switch`, `Card`, `Opacity`, `AspectRatio`, `Wrap`, `ListView`, `SingleChildScrollView`, `GridView` and `ComponentInstance` are implemented in `src/core/document/` (the table below shows the original specification; see "Property enrichment" for what was added); every other row is specified but currently parses as `Unsupported` until its task adds a schema and registry entry.

Child rule: `none` = leaf, `single` = at most 1 child (emitted as `child:`), `multi` = ordered list (emitted as `children:`). **Tier 1** is implemented by T002; tier 2 is specified here so the schema does not churn, and implemented when needed.

| Widget | Tier | Props (defaults in bold) | Children | Allowed parents |
|---|---|---|---|---|
| `Text` | 1 | `text: string` (**"Text"**), `style?: TextStyleProps`, `textAlign?`, `maxLines?: int>=1`, `overflow?: "clip"\|"ellipsis"\|"fade"` | none | any |
| `Icon` | 1 | `icon: string` (Material icon name from curated set, **"star"**), `size?: number`, `color?: ColorValue` | none | any |
| `Button` | 1 | `label: string` (**"Button"**), `variant: "elevated"\|"filled"\|"outlined"\|"text"` (**"elevated"**), `enabled: boolean` (**true**) | none | any |
| `Container` | 1 | `width?`, `height?: Dimension`, `padding?`, `margin?: EdgeInsets`, `alignment?: Alignment`, `decoration?: BoxDecoration` | single | any |
| `Row` / `Column` | 1 | `mainAxisAlignment` (**start**), `crossAxisAlignment` (**center**; Column root: **stretch**), `mainAxisSize: "min"\|"max"` (**max**), `spacing: number>=0` (**0**) | multi | any |
| `Padding` | 1 | `padding: EdgeInsets` (**all 8**) | single | any |
| `SizedBox` | 1 | `width?`, `height?: Dimension` | single | any |
| `Center` | 2 | — | single | any |
| `Align` | 2 | `alignment: Alignment` (**center**) | single | any |
| `Stack` | 2 | `alignment: Alignment` (**topLeft**), `fit: "loose"\|"expand"` (**loose**) | multi | any |
| `Positioned` | 2 | `left?`, `top?`, `right?`, `bottom?`, `width?`, `height?: number` | single | `Stack` only |
| `Expanded` | 2 | `flex: int>=1` (**1**) | single | `Row`, `Column` only |
| `Flexible` | 2 | `flex: int>=1` (**1**), `fit: "loose"\|"tight"` (**loose**) | single | `Row`, `Column` only |
| `Spacer` | 2 | `flex: int>=1` (**1**) | none | `Row`, `Column` only |
| `Divider` | 2 | `thickness?`, `color?: ColorValue` | none | any |
| `IconButton` | 2 | `icon: string`, `size?`, `color?` | none | any |
| `TextField` | 2 | `hintText?`, `labelText?`, `obscureText: boolean` (**false**) | none | any |
| `Checkbox` / `Switch` | 2 | `value: boolean` (**false**) | none | any |
| `Image` | 2 | `source: { kind: "asset", assetId } \| { kind: "network", url }`, `width?`, `height?: Dimension`, `fit?: "cover"\|"contain"\|"fill"\|"fitWidth"\|"fitHeight"\|"none"` | none | any |
| `ListView` | 2 | `scrollDirection: "vertical"\|"horizontal"` (**vertical**), `padding?: EdgeInsets`, `shrinkWrap: boolean` (**false**), `itemSpacing: number>=0` (**0**) | multi | any |
| `SingleChildScrollView` | 2 | `scrollDirection`, `padding?` | single | any |
| `GridView` | 2 | `crossAxisCount: int>=1` (**2**), `mainAxisSpacing`, `crossAxisSpacing: number>=0`, `childAspectRatio: number>0` (**1**), `padding?` | multi | any |
| `ComponentInstance` | reserved (T015) | `componentId: string`, `overrides: Record<string, JsonValue>` | none | any |

Notes:
- `Row`/`Column` `spacing` maps to the `spacing:` parameter (Flutter >= 3.27). Codegen may emit `SizedBox` separators when targeting older Flutter (option in codegen, see `DART_CODEGEN.md`).
- `Positioned`, `Expanded`, `Flexible`, `Spacer` are real nodes so the tree matches the emitted Dart one-to-one. The tree UI may render them as a compact "wrapper" row.

### Unsupported nodes
A node whose `type` is not in the registry (e.g. produced by a newer version, or hand-edited) is **not** discarded:
- The parser wraps it as `{ id, type: "Unsupported", originalType, raw: Record<string, unknown>, children }`, where `raw` holds every original key except `id`, `type`, `children`, `editor` (so props and any unknown top-level keys survive). Children are still parsed recursively.
- The serializer writes it back with its original `type` and props, so import → save → export is lossless.
- Canvas shows an explicit placeholder; codegen emits a diagnostic and a clearly marked `SizedBox.shrink()` placeholder, never misleading code.

### Property enrichment (T023)
Additive, no schema bump (every v1 document stays valid). Properties follow the Flutter constructor, including its assertions (checked by Zod `refine`):
- Shared: `TextStyle` gains `fontFamily`, `decoration`, `wordSpacing`; `BoxDecoration` gains `gradient` (two-stop `LinearGradient`), `shape` (`circle` excludes `borderRadius`); `borderRadius` is a number or per-corner `{topLeft,topRight,bottomRight,bottomLeft}`.
- `Text`: `softWrap`, `semanticsLabel`. `Icon`: `semanticLabel`. `Button`: `icon`, `backgroundColor`, `foregroundColor`, `side`, `borderRadius`, `elevation`, `padding`, `minWidth`/`minHeight` (may be `"infinity"`), `fontSize`, `fontWeight` (emitted through `styleFrom`).
- `Container`: `constraints` (min/max width/height), `clipBehavior` (needs a `decoration`). `Center`/`Align`: `widthFactor`, `heightFactor`. `Stack`: `clipBehavior`.
- New widgets: `Divider`, `IconButton` (standard/filled/filledTonal/outlined), `TextField` (`obscureText` requires `maxLines: 1`, `minLines <= maxLines`), `Checkbox`, `Switch`, `Card`, `Opacity`, `AspectRatio`, `Wrap`, `ListView` (`itemSpacing` exported as `SizedBox` gaps), `SingleChildScrollView`, `GridView` (`GridView.count`).
- Not implemented: `Image` (needs assets, T014), `Radio`, `Slider`, `ListTile`, per-side borders, radial/sweep gradients.

### Component definitions
Implemented (T015). `ComponentInstance` is a widget (`props: { componentId, overrides }`, no children). `exposedProps[].target.prop` is a dotted property path as listed in the widget registry (e.g. `text`, `style.color`, `decoration.color`); only `text`, `number`, `boolean`, `color`, `dimension` and `edgeInsets` properties that are currently set can be exposed. Overrides are validated at layer 3 by re-validating the target widget's whole props with the value applied. Component → component references form a graph that must be acyclic (checked on import and by the insert/move commands). Deleting a widget removes parameters that targeted it; clearing an exposed property is refused; deleting a component that has instances is refused. Original reserved design:

```ts
export type ComponentDefinition = {
  id: string;
  name: string;
  root: WidgetNode;
  exposedProps: {
    key: string;                                 // stable override key
    label: string;
    target: { nodeId: string; prop: string };    // node inside `root`, top-level prop name
  }[];
};
```
- A `ComponentInstance` stores only `componentId` + `overrides` keyed by `exposedProps[].key`. It never copies the definition's subtree.
- Overrides are validated against the target prop's schema. Circular references (a component containing, directly or transitively, an instance of itself) are validation errors.
- Fields exist in schema v1 (empty `components: []`) so T015 adds behavior, not a breaking schema change.

### Theme, assets (shape only)

```ts
export type ThemeDefinition = {
  colors: { id: string; name: string; value: string /* #RRGGBB | #AARRGGBB */ }[];
  textStyles: { id: string; name: string; style: Omit<TextStyleProps, "tokenId"> }[];
};

export type AssetDefinition = {
  id: string;
  name: string;
  mimeType: string;
  byteSize: number;
  width?: number;
  height?: number;
};
```
- Tokens are referenced by `id`, so renaming never breaks references. Deleting a referenced token is rejected by the command layer.
- Asset **bytes are not in the document**; they live in the persistence layer keyed by `asset.id` (T014 defines export bundling).

## Actions
`Action` (`values.ts`) is `{ type: "navigate", screenId, mode: "push" | "replace" } | { type: "back" } | { type: "call", name }`. `name` must be a lowerCamelCase Dart identifier that is not a keyword. It is stored in `onPressed` (Button, IconButton), `onChanged` (Checkbox, Switch, TextField) and `onSubmitted` (TextField); the last two accept only `call`. `navigate.screenId` is a reference, checked by `referenceError` (commands) and `validateInvariants` (import). `deleteScreen` clears actions pointing to the deleted screen inside the same undoable command. Actions use the `action` control kind, which is not exposable as a component parameter.

## State variables and bindings
`ProjectDocument.state?: { variables: StateVariable[] }` (`src/core/document/state.ts`, additive; `schemaVersion` stays 1). `StateVariable = { id, name, type: "string"|"int"|"double"|"bool", initial, scope: { type: "app" } | { type: "screen", screenId } }`; `name` is a lowerCamelCase Dart identifier (`functionNameError`), unique project-wide; `initial` matches `type` (`int` is an integer). References use the `id`.
- `StateVariable.persist?: boolean`: global (`app`) variables only (Zod refine + invariant; moving a variable off the global scope clears it). The storage `flow` node/step has `secure?: boolean` (`flutter_secure_storage`; unset = `shared_preferences`).
- **Bindings**: `valueVariable` (variable id) on `TextField` (string), `Checkbox`/`Switch` (bool), `Slider` (double), `RadioGroup` (int, the selected index). A bound widget takes the variable's `initial` instead of its static value (the inspector shows "Bound to <name>"). The `variable` control kind is not exposable as a component parameter.
- **Actions**: `{ type: "set", variableId, value }` (the `setState` equivalent; the literal must match the type; allowed wherever `Action` is allowed, not in `call`-only slots such as `onChanged`) and a `variable` call argument `{ type: "variable", variableId }` (read when the action runs).
- **Display**: `{{state.name}}` in `Text.text` and `Button.label`. Unknown names stay as written (`codegen/missing-variable`).
- **Scopes**: `app` (global), `screen` (only that screen; resets when it closes) and `component` (`{ type: "component", componentId }`: one copy **per instance**, usable only inside that component).
- **Rules** (`variableUseError`, checked by `validateInvariants` and the commands): the variable exists, binding/`set` types match, a screen-scope variable is usable only inside its own screen, a component can use app-scope variables and its own (not a screen's), a screen cannot use a component's. `deleteComponent` removes the component's variables; `detachInstance` is refused while the component uses its own state. `addVariable`/`updateVariable`/`deleteVariable` (`state-commands.ts`): rename rewrites `{{state.old}}`; a type change or delete of a used variable fails with `in-use`; `deleteScreen` removes that screen's variables; `duplicateScreen` clones them (`nameCopy`) and re-points the copy; `moveNode`/`createComponentFromNode` re-check scope.

## Action flows
`Action` gains `{ type: "flow", name?, nodes, edges, start? }` (`name`: the author's label, 1–60 chars, trimmed): a **node graph** (`flow-model.ts`), accepted wherever an action is, including the call-only callbacks (`onChanged`, `onSubmitted`: `eventActionSchema`). Existing actions stay valid; the editor converts one into a one-node flow. The first version's `{ type: "flow", steps }` is still accepted and converted to a graph with an automatic layout (`stepsToFlow`), so the stored form is always the graph.
- **Nodes** `{ id, position, body }`; `body` is one of `navigate`, `back`, `update` (`set | increment | decrement | toggle | reset`), `call` (operand `args` ≤ 4, optional `output {name, type}`, `await`), `if` (`condition`), `repeat` (`count` operand), `while` (`condition`), `snackbar` (`{{state.x}}` allowed), `wait` (1–60 000 ms), `terminate`. **Edges** `{ from, port, to }` with `from` = a node id or `"start"` (the event trigger). Ports: `next` (all but `terminate`), `then`/`else` (`if`, `elseIf`), `body` (`repeat`, `while`, `forEach`), `error` (an awaited `call`). Limits: 100 nodes, 200 edges.
- **More node kinds** (same graph rules): `dialog` (`title`, `message?`, `confirmLabel?`, `cancelLabel?`; ports `then` = confirmed, `else` = cancelled/dismissed, `next`), `sheet` (`title?`, `message`), `http` (`method`, `url`, `body?`, `json?`, `output?`/`status?` names → string/int outputs, `result?: { variableId, path }[]` → reads JSON paths of the response into state variables via `decodeJsonSafe` / `json*At`, ports `next`, `error`), `storage` (`op` save/load/remove, `key`, `value?` or `variableId?`), `openUrl` (`url`), `copy`/`share` (`text`), `haptic` (`feedback`). Steps have the same shapes; `dialog` and `http` nest their branches like `if`/`call`.
- **Control and convenience kinds**: `elseIf` (`condition`; ports `then`/`else`/`next`) chains from an `if` or another `elseIf` `else` port and exports as a Dart `else if`; a standalone `elseIf` exports as a plain `if`. `forEach` (`listVariableId`, `itemVariableId`, `indexVariableId?`, `max?`; ports `body`/`next`) walks a JSON list into a *different* JSON variable, with an optional int index, capped at 1000 items. `setMany` (`changes`: 1–8 `{ variableId, op, value? }`) writes several variables in order using the same rules as `update`. `setAsync` (`op` start/success/failure, status text variable, optional JSON data and text error variables) writes the three phases used by the `AsyncBuilder` widget; `log` (`message` operand) emits `debugPrint` and adds `package:flutter/foundation.dart`. All are additive: `schemaVersion` stays 1 and older documents remain valid.

- **Rules** (`flowStructure`, `flow-model.ts`): one link per port, one incoming link per node, no cycles, links only to existing nodes/ports. Nodes not reachable from Start are *orphans*: kept (shown greyed in the editor), not validated, not exported (`codegen/flow-orphans`, info). A flow with nothing connected is a no-op. `if`/`elseIf`/`repeat`/`forEach`/`while`/`call` fork into extra ports and their `next` port is the continuation after the branches (the merge); free-form merges and loops through links are refused (use Repeat/While/For each).
- **Structured steps**: `flowToSteps(flow)` turns the graph into nested `Step[]` (the form validation and export use); `flow-graph.ts` has the pure editor operations (`connect`, `disconnect`, `addNode` with insertion in the middle of a chain, `removeNode` which heals the chain, `moveNode`, `updateBody` which drops links to ports the new kind lacks).
- Function parameters `{ name, type, nullable? }` export as `String`/`String?`, …; a definition can also declare `returnsNullable?`. A call action argument may be `{ type: "null" }`, accepted only by a nullable parameter.
- Operands: `value`, `variable`, `event` (the callback's value), `output` (an earlier call's result). Conditions: `compare` (`eq ne lt le gt ge`), `and`/`or` (2–10 items), `not`.
`flowErrors` (`flows.ts`, run by `validateInvariants` and the commands) checks the structure and types (an int fits a double; ordering needs numbers; toggle needs a bool; increment needs a number; a repeat count is a number), that `event` is used only where the widget gives a value (`EVENT_VALUE_TYPES`), that outputs are defined earlier in scope (branch outputs do not leak out; names lowerCamelCase, unique, not `ref/context/value`), that nothing follows `terminate`. Variable existence/scope, function renames, `functionHomes`, variable-in-use counts and `deleteScreen` (navigate nodes are removed and the chain kept; a flow left empty is removed) all look inside flows.

## Conditional UI
Every node (`NodeBase`, `types.ts`; additive, `schemaVersion` stays 1) can carry two optional fields beside `editor`; both are Zod-validated (`conditional.ts`, `knownNodeBaseSchema`) and preserved on unsupported nodes:
- `visibleWhen?: { when: Condition, elseIf?: Condition[], else: "remove" | "keepSpace" }`: the widget is shown while `when` or any of the up-to-8 `elseIf` conditions holds (built with `visibilityHolds`, the canvas preview and the Dart export all agree); when none holds, `remove` leaves it out and `keepSpace` keeps its space (`Visibility(maintainSize: true)`). The shared editor lets `and` and `or` groups nest up to 3 deep, each item editable and negatable. `Expanded`, `Flexible`, `Spacer` and `Positioned` must stay direct children, so they only support `remove`. Every widget type of the registry, `ComponentInstance` and `CustomWidget` can have one (a test enumerates the registry); `SlotContent` (structure, not a widget) and unsupported nodes cannot.
- `propRules?: Record<propPath, { when: Condition, value }[]>`: per property, up to 8 rules; the first matching rule wins and the property's own value (possibly **unset**: then the Flutter default) is the default. **Generic over the property descriptors and addressed by path** (`rules.ts`): `propPath` is dotted and addresses list items by index, e.g. `text`, `style.fontSize`, `padding.top` (a side), `decoration.borderRadius.topLeft` (a corner), `decoration.border.width`, `decoration.boxShadow.0.blurRadius`. A path resolves through the descriptor's control (`resolveRulePath`: object fields, list items, edge-inset sides, radius corners); every control takes rules except `action` (a flow already has the If block), `variable` (a binding), `dataset` (sample rows) and `asset` (an imported image). On a `ComponentInstance` the path is the parameter's key (the value is checked by the exposed property it targets, so a parameter can be a text, number, boolean, color, size or spacing); on a `CustomWidget` it is the prop's key (checked by the prop's type; a color is a `#RRGGBB` string). The value is checked with the widget's own props schema (`overrideValueError`: type, range, cross-field refinements, evaluated with the value put in place), so a rule can be added without a static value and a refused value comes back with the schema's reason; color tokens are checked like any other reference (`nodeReferences`). Rules follow their list items (`reindexRules`: removing a shadow shifts the later rules down) and go when what they set no longer fits (`pruneRules`, run by `setNodeProps`, a component parameter removed or renamed, a custom prop removed or retyped).
- **Validation** (`nodeConditionError`, run by `validateInvariants` and by every command): conditions use the flow checks (`conditionProblems` in `flows.ts`): the variable exists, types are comparable (only numbers can be ordered), no JSON variable; `event` and call-`output` operands are rejected (there is no event). Variable scope uses the same rules as flows, because `nodeVariableUses` includes the conditions: a screen variable only in its own screen, a component sees app scope and its own variables. A variable used in a condition cannot be deleted; duplicating a screen remaps them (and `{{state.x}}` inside condition texts).
- **Commands** (`condition-commands.ts`, all undoable): `setNodeVisibility`, `setVisibilityElse`, `addPropRule`, `updatePropRule`, `removePropRule`, `movePropRule`, `clearPropRules` (back to a fixed value).
- **Canvas**: the canvas has no run time, so it shows the result with variables at their **initial values** (`previewVisibility`, `applyPropRules` / `applyRules`, `evaluateCondition`; an instance's parameter rules are applied through the `prepare` hook of `expandInstances` before it is expanded); the toolbar "conditions" toggle shows every widget instead (`previewConditions`, editor state). Conditional widgets carry `data-conditional` (dotted outline) and a Layers icon. An expanded instance keeps its own `visibleWhen` (and-ed with the component root's).

## Functions
`ProjectDocument.functions?: { id, name, body, imports? }[]` (`src/core/document/functions.ts`, additive). `name`: lowerCamelCase Dart identifier, unique, not `<variable>Provider`; `body` ≤ 20 000 chars with balanced `() [] {}` outside strings/comments (`functionBodyError`, a heuristic: string interpolations count as code, block comments nest); `imports`: ≤ 10 `dart:`/`package:` URIs. Matched to `call` actions by name; calls without a definition still export a TODO stub. `functionHomes(doc)` says where each called name is exported. Commands (`function-commands.ts`): `addFunction`, `updateFunction` (refuses a body that fails the check), `renameFunction` (rewrites every `call` in screens, scaffolds, components, variants and instance overrides), `deleteFunction` (calls become stubs).
- **Routing.** `doc.routing?: { guards: Guard[] (≤ 10), notFoundScreenId?, errorScreenId? }`, `Guard = { id, name, condition: Condition, redirectTo, scope: { mode: all | only | except, screenIds } }` (`src/core/document/routing.ts`). A guard blocks while its condition is true; the redirect target is never covered. Invariants (Zod + `validateInvariants` + every command): the condition uses only literals and **global** variables and type-checks like a flow condition; `redirectTo`, scope screens, 404 and error screens exist and have no route parameters; an `only` guard lists a screen; the guard covers some screen other than its target. A guarded variable counts as used (cannot be deleted, and cannot leave the global scope); `setScreenRoute` refuses parameters on a screen the routing uses; `deleteScreen` drops guards that redirect there, removes it from scopes and clears the 404/error picks. Commands: `addGuard`, `updateGuard`, `deleteGuard`, `moveGuard`, `setRoutingScreen`.
- **Screen body and wrap.** `setScreenBody(screenId, column | listView | scroll | stack | center)` rebuilds the root (same node id and editor flags; a scroll body is `SingleChildScrollView > Column`, a Center with several children gets a Column) and validates every child against the new parent, changing nothing on failure. `wrapNode(nodeId, Padding | Center | Container | SizedBox | Card | Expanded | SingleChildScrollView)` replaces the node (or a screen/component root) with the wrapper holding it. Scaffold gains `statusBar: { icons: auto | light | dark, color? }` and `safeArea: { top, bottom }`; `safeInsets(scaffold)` gives the space the canvas and the layout validator keep free.
- **On load.** `scaffold.onLoad?: FlowAction` (a graph flow; edited with `setScaffoldPart(screenId, "onLoad", flow)`; checked like any scaffold flow, with no event value). A non-empty flow makes the screen stateful in the export.
- **Screen events.** `scaffold.onDispose`, `onResume`, `onPause`, `onRefresh`: optional `FlowAction`s, same editing and checks as `onLoad` (`SCREEN_EVENTS` in `scaffold.ts`). `onDispose` is additionally restricted to steps without `BuildContext` (`disposeFlowError`). Optional fields: projects saved before them load unchanged, no migration. `listFlows(doc)` (`flow-index.ts`) derives the Flows tab list.
- **JSON.** `StateVariable.type` gains `json` (initial = JSON text, validated by `JSON.parse`; `persist` refused). Flow blocks `parseJson {source, variableId}` (ports next/error) and `jsonGet {variableId, path, into}`; paths match `jsonPathSchema` (`a.b[0].c`). `DataSet.source?: { variableId, path?, keys? }` makes a list read its rows from a JSON variable (sample rows stay for the canvas). Uses are checked by `VariableUse` kinds `json`/`scalar`.
- **Forms.** `TextField.validation?: { required?, minLength?, email?, message? }`; flow block `validateForm` (ports then = valid, else = invalid, next; refused in component flows). Export: a field with rules is a `TextFormField` (`autovalidateMode: onUserInteraction`, `validator:`), a bound field is wrapped in `SyncedText(value: ref.watch(v), builder: (controller) => …)` (`lib/shared/widgets/synced_text.dart`, syncs the controller after the frame), and a screen with a Validate form step wraps its body in `Form(key: _formKey)` inside a `StatefulWidget`/`ConsumerStatefulWidget` (`_formKey.currentState?.validate() ?? false`).

## Route parameters, RadioGroup
`ScreenDocument.route` accepts `:lowerCamel` segments (`routeParams`, unique per route; not on the first screen); `navigate.params?: Record<string,string>`. `RadioGroup { options (2–10, unique), selected, activeColor?, enabled, onChanged? }` (`strings` control kind).

## Named slots and action parameters
`ComponentDefinition.slots?: { key, nodeId }[]` (lowerCamelCase, unique, not a parameter, not `key/child/children`; each node a slot candidate, distinct from the default slot). Instances fill them through direct `SlotContent { slot }` children (hidden from the library, allowed only under `ComponentInstance`, one per key, validated with the slot node's own placement rules via `placementErrorInProject`). `expandInstances`/`materializeInstance` fill every slot node; the wrapper is never rendered. `action` is an exposable control: instance overrides hold `{ type: call|navigate|back }`, are screen-reference-checked and cleared when the screen is deleted; variants cannot set them.

## Scaffold extras, gradients, arguments
Scaffold gains `endDrawer`, `bottomAppBar` (mutually exclusive with `bottomNav`), `appBar.tabs/tabsScrollable` and docked FAB locations (which require `bottomAppBar`). `gradient.kind` (`linear|radial|sweep`) and `gradient.radius` (radial only); `decoration.borderSides` (exclusive with `border`, `borderRadius` and `shape: circle`, mirroring Flutter's asserts). `call` actions have optional `args: ({type: string|number|boolean, value})[]` (max 4).

## ListTile, Slider, onTap, routes
New widgets `ListTile` and `Slider` (Slider refinements mirror Flutter's asserts). `onTap?: Action` on Container, Text, Image, Icon, Card (reference-checked like other screen references). `ScreenDocument.route?` (`ROUTE_PATTERN`: `/` or `/a/b-c_d`, unique; `/` only for the first screen unless it has its own route).

## Sample data for lists
`ListView.data` / `GridView.data` = `{ fields: lowerCamelCase[1..8], rows: string[][≤50] }` (every row has one value per field, validated by `dataSetSchema`). The first child is the item template; `fillPlaceholders`/`dataRow` (values.ts) substitute `{{field}}` for the canvas. Additive and optional.

## Content slots and variants
`ComponentDefinition.slotNodeId` (a container node of the component) and `variants: [{ key, name, values }]` are optional and additive; `ComponentInstanceProps.variant` selects one. An instance may have `children`: they fill the slot (`expandInstances`/`materializeInstance`), checked with the slot node's own placement rules (`placementErrorInProject`). Value precedence: definition < variant < instance override. Variant `key` is lowerCamelCase (Dart named constructor); values are validated like overrides and cannot be color roles.

`CustomWidget` (custom widgets, see `custom-widgets.ts`): `props: { widgetId, values: Record<string, string | number | boolean> }`, children are `SlotContent` blocks only, one per `widget`-type prop of the definition (`customWidgetNodeProblems`). Definition props are `string | int | double | bool | color | asset | select | action | widget`; `asset` stores an asset id and exports its path, `select` stores one of `options` and emits a Dart string or, with `raw: true`, a dotted Dart token, `action` stores an `Action` and exports a `VoidCallback` parameter (default `() {}`) whose body calls the generated action function. Any non-slot prop can be `nullable`: its Dart type gets `?`, its default is `null`, and instances may store `null` (the schema accepts it and `customValueFits` checks it). Commands: `addCustomWidget`, `updateCustomWidget` (props edits migrate instances: stale values and slots are dropped, new slots added), `renameCustomWidget`, `deleteCustomWidget` (refused while used), `createCustomWidgetNode`, `setCustomWidgetValue`, and `addSlotContent` for a custom instance. `scaffold.customBottomBar?: { widgetId, values }` puts a custom widget in the `bottomNavigationBar` slot; it is mutually exclusive with `bottomNav` and `bottomAppBar`, counts as a use for deletion, and exports nothing while `widgetId` is empty.

## Color roles and assets
`ColorValue` is `{ hex } | { tokenId } | { role }`; `role` is one of `COLOR_ROLES` (Material 3 `ColorScheme` fields) and resolves through the canvas scheme (`resolveColorHex(color, theme, scheme)`). Assets are metadata in `document.assets` (`addAsset`/`renameAsset`/`deleteAsset`); bytes live in the `AssetStore` (IndexedDB database `flutter-ui-studio-assets`, key `projectId/assetId`). `Image` props: `asset` xor `url`, `fit`, `width`, `height`, `borderRadius`, `semanticLabel`; `asset` is a reference checked like tokens.

## Screen scaffold
`ScreenDocument.scaffold` is optional and additive: `{ appBar?, bottomNav?, fab?, drawer?, backgroundColor? }` (`src/core/document/scaffold.ts`). They are structured data, not widget trees. Constraints mirror Flutter: a `NavigationBar` needs 2–5 items and a valid `selectedIndex`; an app bar has at most 4 actions. Colors may be tokens, actions use the shared `Action` value; both are reference-checked (`scaffoldReferences`) on edit and import. Edited with `setScaffoldPart` (one part at a time, coalesced). `scaffoldInsets` gives the chrome heights (56 / 80 px) that the canvas and the layout validator subtract from the screen.

**Conditional chrome** (`src/core/document/scaffold-conditions.ts`, additive): every scaffold part and every list item can hold `visibleWhen?: { when: Condition, else: "remove" }` (the same shape as a widget's, but only `remove`: there is no space to keep; `else: "keepSpace"` is rejected by the schema). Where it can go:
- whole parts: `appBar`, `drawer`, `endDrawer`, `fab`, `bottomNav`, `bottomAppBar` (`visibleWhen` on the part);
- pieces of a part: `appBar.titleVisibleWhen`, `appBar.leadingVisibleWhen` (the automatic back/menu button; only meaningful while `automaticallyImplyLeading` is on), `drawer.headerVisibleWhen` / `endDrawer.headerVisibleWhen`;
- list items: `appBar.actions[i]`, `appBar.tabs[i]`, `drawer.items[i]`, `endDrawer.items[i]`, `bottomNav.items[i]`, `bottomAppBar.items[i]` (`visibleWhen` on the item; it moves with the item when the list is edited).
**Conditional values on the chrome**: `scaffold.propRules` (`scaffoldSchema`, same `PropRules` shape) holds the rules of every chrome field, with paths that start with the part: `appBar.title`, `appBar.titleStyle.fontSize`, `appBar.actions.1.color`, `drawer.items.0.label`, `bottomNav.items.2.icon`, `fab.location`, `statusBar.icons`, `safeArea.top`, `backgroundColor`. The fields are the `SCAFFOLD_PARTS` descriptors (`scaffoldRuleTarget`); a whole part and the screen events are not values (use the part's `visibleWhen`; an event is a flow). The value is checked by re-validating the whole scaffold with it in place (`scaffoldRuleValueError`). Commands: `addScaffoldRule`, `updateScaffoldRule`, `removeScaffoldRule`, `moveScaffoldRule`, `clearScaffoldRules` (one undo step each; `setScaffoldPart` re-indexes and prunes rules when a part or an item changes). `applyScaffoldConditions` applies the values first, then the visibility.
Not conditional: the screen events (a flow has its own condition step). Components have no chrome; their widgets use the widget `visibleWhen`.
Rules that keep the generated Flutter valid: a bottom navigation needs **at least 2 items without a condition** (Flutter asserts 2+ destinations) and an app bar with tabs needs **at least 1 tab without a condition** (the `TabBar` controller follows the visible tabs). `bottomNav.selectedIndex` always counts **every** item; the export and the canvas map it over the items that are shown (the position among the shown ones, or the first item while the selected one is hidden). Conditions are checked with the same scope rules as widgets (`conditionProblems`: variables only, in the screen's scope) by `setScaffoldPart`, `validateInvariants` and the command `setScaffoldVisibility(doc, screenId, target, visibility | undefined)` (`src/core/commands/condition-commands.ts`; one undo step; target = `{ part, slot? | list?+index? }`). `applyScaffoldConditions(scaffold, holds)` gives the chrome as the canvas shows it.

Scaffold titles: `appBar.titleStyle` and `drawer.titleStyle` are `TextStyleProps`; their `tokenId` is a theme *text style* (validated against `theme.textStyles`, unlike color `tokenId`s). Icon extras are additive optional props: `Button.iconSize/iconColor`, `TextField.prefixIconColor/suffixIconColor`, nav/drawer item `iconColor/iconSize`, `appBar.actions[].color/size`, `fab.iconSize`.

## App theme
`theme.app` is optional and additive: `{ seedColor: hex, themeMode: "light" | "dark" | "system", useMaterial3: boolean, fontFamily?: string }`, edited with `setAppTheme` (merge patch, `null` removes; coalesced for color-picker drags). The canvas previews it by computing `ColorScheme.fromSeed` with `@material/material-color-utilities` (`src/core/theme/scheme.ts`, same tonal-spot algorithm as Flutter); `system` previews as light and projects without `theme.app` keep the baseline palette.
Theme modes (additive, all optional): `theme.app.lightOverrides` and `theme.app.dark = { seedColor?, overrides? }` (partial maps of `ColorRole` → hex), `theme.app.themeModeVariableId` (a global bool variable; invariant + the variable counts as used, so it cannot be deleted or retyped), and `ColorToken.darkValue`. `canvasScheme(app, brightness)` applies the shown mode's seed and overrides; `resolveColorHex` returns a token's `darkValue` when the scheme is dark. The canvas brightness is editor state (`previewBrightness`, toolbar sun/moon), not part of the project.

## IDs
- Generated IDs: `${prefix}_${nanoid(10)}` with prefixes `prj`, `scr`, `nod`, `cmp`, `ast`, `tok`.
- IDs are unique across the whole project (screens, all nodes including component definition subtrees, assets, tokens).
- Duplicating a subtree regenerates every ID recursively. IDs are never derived from array position.
- Test fixtures may use readable IDs (`node-column-1`).

## Validation

Three layers, run at every trust boundary (import, load from IndexedDB, migration output):

1. **Structure** — Zod: project/screen/theme/asset shapes, node base (`id`, `type`, `children`, `editor`), `schemaVersion`.
2. **Props** — per-widget Zod schema looked up in the registry by `type`. Validation is two-phase because a recursive tree cannot be a single `z.discriminatedUnion`: the structural schema accepts `props: unknown`, then each node's props are parsed with its widget schema. Unknown `type` → Unsupported node (not an error).
3. **Tree invariants** — unique IDs; child arity (`none`/`single`/`multi`); allowed-parent rules; no component cycles; token/asset/component references resolve.

Layers 1–3 failures are **errors** and reject the document with path-addressed messages (e.g. `screens[0].root.children[2].props.padding.top: expected number >= 0`). The command layer (T008) guarantees edits never produce them.

Layout *quality* problems that are valid documents (e.g. `Expanded` child of an unbounded `ListView`, overflow likely) are **diagnostics**, not errors — see `LAYOUT_ENGINE.md`.

## Rules
- `props` contain only values needed to render/export the widget.
- `editor` contains authoring metadata and is never emitted to Dart.
- `children` order is meaningful and defines layout order.
- Never silently discard, coerce, or "fix" imported data.
- Application code uses the inferred discriminated union; `unknown` appears only at parse boundaries and in `Unsupported` nodes.

## Example

```json
{
  "id": "node-column-1",
  "type": "Column",
  "props": { "mainAxisAlignment": "start", "crossAxisAlignment": "stretch", "mainAxisSize": "max", "spacing": 12 },
  "children": [
    { "id": "node-text-1", "type": "Text", "props": { "text": "Welcome", "style": { "fontSize": 24, "fontWeight": 700 } }, "children": [] },
    { "id": "node-pad-1", "type": "Padding", "props": { "padding": { "top": 8, "right": 8, "bottom": 8, "left": 8 } }, "children": [
      { "id": "node-btn-1", "type": "Button", "props": { "label": "Continue", "variant": "filled", "enabled": true }, "children": [] }
    ] }
  ]
}
```

## Versioning
- Increment `schemaVersion` for breaking document changes (renamed/removed prop, changed meaning). Adding an optional prop or a new widget type is **not** breaking.
- `migrate(raw: unknown): ProjectDocument` reads `schemaVersion` first, applies each step in order, then runs full validation. Versions newer than supported produce a clear "unsupported schema version" error.
- Keep fixtures for every old version and test migrations deterministically.
