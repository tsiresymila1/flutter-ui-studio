# T044 — Mobile app config, native files and APK build

**Status:** done
**Priority:** P1

## Scope
- `mobile` config on `ProjectDocument`: app id, version, permissions (9 curated), hand-written native files (path + content).
- Left dock "Mobile app" tab: edit identity, toggle permissions, add/edit/remove native files.
- Codegen: `AndroidManifest.xml` with the selected permissions, `ios/Runner/Info.plist` with usage descriptions, native files placed as-is, `pubspec.yaml` version from the config. `flutter create .` keeps them.
- `mobile-build.yml` workflow (manual trigger): exports a starter, `flutter create .`, `flutter build apk --release`, uploads the APK artifact. Play Store publish step included but commented out until `PLAY_STORE_SA_KEY` is set; iOS job scaffolded behind secrets.

## Acceptance criteria
- `mobile.test.ts` verifies manifest, plist, native files and version in the export.
- `typecheck`, `lint`, full Vitest suite pass.
