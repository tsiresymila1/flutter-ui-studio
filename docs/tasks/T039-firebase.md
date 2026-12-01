# T039 — Firebase backend

**Status:** done
**Priority:** P1

## Scope
- New connection kind `firebase` (at most one per project).
- Two flow blocks: `firebaseAuth` (sign in / sign up / sign out) and `firestore` (get / add / set / delete), with error ports.
- Codegen: `lib/shared/firebase.dart` initializes Firebase from `--dart-define` values (API key, app id, sender id, project id) — no secrets are stored in the project file; `main()` awaits init. Packages `firebase_core`, `firebase_auth`, `cloud_firestore` are added only when used.
- Flow editor: node labels, icons and forms for both blocks; validation requires a Firebase connection.

## Acceptance criteria
- `firebase.test.ts` verifies generated init, auth and Firestore calls; `scripts/firebase-check.sh` runs real `flutter analyze lib` (no errors from generated code).
- `typecheck`, `lint`, full Vitest suite pass.

## Notes
Config is read with `String.fromEnvironment`, so the same project JSON can target dev/prod by passing different `--dart-define` values at build/run time.
