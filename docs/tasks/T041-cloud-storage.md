# T041 — Push notifications and file storage

**Status:** done
**Priority:** P1

## Scope
- `fcm` flow block: request permission, get token (bound to a variable), subscribe/unsubscribe topic (needs the Firebase connection).
- `fileStorage` flow block: save/load/delete a text file in the app documents directory (`path_provider` + `dart:io`).
- Packages `firebase_messaging` and `path_provider` emitted only when used.
- Deep links: existing go_router screen paths already work as in-app deep links (`context.go('/path')`); platform link configuration stays a native build concern.

## Acceptance criteria
- `cloud-storage.test.ts` verifies generated calls; `scripts/cloud-storage-check.sh` runs real `flutter analyze lib` (no errors from generated code).
- `typecheck`, `lint`, full Vitest suite pass.
