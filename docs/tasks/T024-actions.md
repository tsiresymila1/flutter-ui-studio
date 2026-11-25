# T024 — Actions and drag-to-move

**Status:** done  
**Priority:** P1  
**Depends on:** T008, T012, T013, T015

## Objective
Let widgets do something (go to a screen, go back, call a function) and let users move existing widgets by dragging.

## Scope
- `Action` value (`navigate` | `back` | `call`) validated with Zod; Dart function names must be lowerCamelCase and not reserved.
- Props: `Button`/`IconButton.onPressed`; `Checkbox`/`Switch`/`TextField.onChanged`; `TextField.onSubmitted` (calls only).
- Screen references are validated like token references (command, import); deleting a screen clears actions that target it.
- Inspector `action` control; Dart codegen (go_router calls and `lib/router/app_router.dart`, `lib/actions/app_actions.dart` stubs, manifest `actions`/`routes`).
- App theme (`theme.app`, seed color) → `lib/theme/app_theme.dart` and `lib/app.dart`.
- Drag to move on the canvas and in Layers; drag a component into a container (`features/widget-library/drop.ts`).

- Screen scaffold (app bar, bottom navigation, FAB, drawer, page background) in `ScreenDocument.scaffold`, edited in the screen inspector, drawn on the canvas, exported as Material widgets.
- Canvas preview of the app theme (`ColorScheme.fromSeed`).

- UI: shadcn/ui-style Radix components (`src/components/ui/select.tsx`, `popover.tsx`, helper `src/lib/utils.ts`) replace native selects and host the floating icon picker; Layers moved to the right dock above the Inspector.

## Not covered
Action parameters on components, actions on non-interactive widgets, function arguments, state, custom route paths, nested/shell routes, route parameters, widgets as scaffold slots (e.g. a custom app bar `title` widget), tabs/`TabBar`, `BottomAppBar`, end drawer, color roles (`colorScheme.primary`) as widget colors.
