#!/usr/bin/env bash
# Exports the showcase project exactly as the editor's "Flutter files + images" zip does (project mode),
# turns it into a Flutter app with `flutter create .` (as the generated README says), then runs
# `flutter pub get`, `flutter analyze` (no errors/warnings) and a widget smoke test (renders, go_router navigation works).
# Usage: scripts/flutter-check.sh [work-dir]   (needs `flutter` on PATH and network for pub get)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-${TMPDIR:-/tmp}/studio_flutter_check}"
APP="$WORK/showcase"

rm -rf "$APP"
mkdir -p "$APP/test"
(cd "$ROOT" && DUMP_DIR="$APP" npx vitest run src/core/codegen/export-showcase.test.ts >/dev/null)

# Imported images: the export lists them in the manifest; write a 1x1 PNG at every referenced path.
PNG="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
mkdir -p "$APP/assets/images"
node -e '
const m = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
for (const a of m.assets) require("fs").writeFileSync(process.argv[2] + "/" + a.path, Buffer.from(process.argv[3], "base64"));
' "$APP/flutter_ui_studio_manifest.json" "$APP" "$PNG"
cp "$ROOT/scripts/flutter_smoke_test.dart" "$APP/test/smoke_test.dart"

cd "$APP"
flutter create . --project-name showcase >/dev/null   # adds the platform folders, keeps our pubspec/lib
flutter pub get >/dev/null
# Newer SDKs flag package:flutter/material.dart as deprecated (info); only real problems fail the check.
flutter analyze --no-fatal-infos
flutter test
