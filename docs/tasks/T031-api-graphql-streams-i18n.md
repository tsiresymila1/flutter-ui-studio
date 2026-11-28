# T031 — GraphQL, streams, i18n skeleton, widget test

**Status:** done  
**Priority:** P2  
**Depends on:** T027, T028, T030  
**Estimate:** large

## Objective
Final phase of the "complete apps" program: more backend protocols, stream flows, translation skeleton and a generated smoke test.

## Scope
- GraphQL connection kind (operation text → POST with variables).
- WebSocket and SSE connection kinds → `Stream<String>` clients; `streamListen` / `streamStop` flow blocks with a shared subscription helper.
- `lib/l10n/app_en.arb` generated from literal UI strings.
- Stronger `test/widget_test.dart` (pumps the app, asserts a `Scaffold` renders).
- Tests and docs.

## Acceptance criteria
- GraphQL exports `http.post` with query and typed variables; WS/SSE export `Stream<String>` and the pubspec gains `web_socket_channel` for WS.
- Stream blocks export `listenStream` / `stopStream` and a shared `lib/shared/streams.dart`.
- ARB contains literal texts and skips `{{variable}}` strings.
- `typecheck`, `lint` and the full Vitest suite pass.

## Not included
A real Dart LSP/analyser in the browser would require a persistent analyzer server (or a WASM port). The editor keeps its local structural markers and the generated `flutter analyze` in `scripts/flutter-check.sh` remains the source of truth for real type errors.
