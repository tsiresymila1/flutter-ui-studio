# T038 — Missing widgets (FlutterFlow parity)

**Status:** done
**Priority:** P1

## Scope
Added six widgets with real Dart generation and canvas preview:
- `Progress` → `CircularProgressIndicator`
- `Badge` → `Badge(label: Text(...))`
- `Chip` → `Chip(label: Text(...))` with optional action
- `Tooltip` → `Tooltip(message:, child: Text(...))`
- `ExpansionTile` → `ExpansionTile(title:, children: [...])`
- `SearchBar` → Material 3 `SearchBar(hintText:)`

## Acceptance criteria
- `widgets-extra.test.ts` verifies codegen output; `scripts/widgets-extra-check.sh` runs real `flutter analyze` on the export (no errors from generated code).
- `typecheck`, `lint`, full Vitest suite pass.
