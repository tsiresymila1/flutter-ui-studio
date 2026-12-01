# T045 — Server-side APK build

**Status:** done
**Priority:** P1

## Scope
- `builder/` service: a minimal HTTP server inside `ghcr.io/cirrusci/flutter:latest` that receives a Flutter project zip, runs `flutter create . --platforms android` + `flutter pub get` + `flutter build apk --release`, and returns the APK.
- `docker-compose.vps.yml`: `builder` service (Flutter + Android SDK + Java), internal port 3100.
- `POST /api/build/apk`: validates the project, generates the Dart export, zips it (no images — they live in the browser), forwards to the builder, streams the APK back.
- Export menu → "Build APK (server)": downloads `app-release.apk`.
- `BUILDER_URL` env var (default `http://builder:3100/build`).

## Play Store / App Store
- Play Store: the `mobile-build.yml` workflow includes a commented `r0adkll/upload-google-play` step; needs the `PLAY_STORE_SA_KEY` secret.
- App Store: the iOS job is scaffolded but disabled until Apple certificate secrets exist.

## Acceptance criteria
- `typecheck`, `lint`, full Vitest suite pass.
- The builder service is self-contained in the Flutter image; the web image stays small.
