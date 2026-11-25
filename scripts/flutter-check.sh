#!/usr/bin/env bash
# Exports the showcase project and checks the generated Dart with the real Flutter SDK:
# `flutter analyze` (must report no errors/warnings) and a widget smoke test (renders, go_router navigation works).
# Usage: scripts/flutter-check.sh [work-dir]   (needs `flutter` on PATH and network for `pub add go_router`)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-${TMPDIR:-/tmp}/studio_flutter_check}"
APP="$WORK/app_check"

if [ ! -d "$APP" ]; then
  mkdir -p "$WORK"
  (cd "$WORK" && flutter create --project-name studio_check -e app_check >/dev/null)
  (cd "$APP" && flutter pub add go_router >/dev/null)
fi

rm -rf "$APP/lib" "$APP/test"
mkdir -p "$APP/test"
(cd "$ROOT" && DUMP_DIR="$APP" npx vitest run src/core/codegen/export-showcase.test.ts >/dev/null)
printf "import 'package:flutter/material.dart';\nimport 'app.dart';\n\nvoid main() => runApp(const App());\n" > "$APP/lib/main.dart"
cp "$ROOT/scripts/flutter_smoke_test.dart" "$APP/test/smoke_test.dart"

# Imported images: the export lists them in the manifest; the check writes a 1x1 PNG at every referenced path.
mkdir -p "$APP/assets/images"
PNG="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
node -e '
const m = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
for (const a of m.assets) require("fs").writeFileSync(process.argv[2] + "/" + a.path, Buffer.from(process.argv[3], "base64"));
' "$APP/flutter_ui_studio_manifest.json" "$APP" "$PNG"
if ! grep -q "assets/images/" "$APP/pubspec.yaml"; then
  printf "\n  assets:\n    - assets/images/\n" >> "$APP/pubspec.yaml"
fi

cd "$APP"
# Newer SDKs flag package:flutter/material.dart as deprecated (info); only real problems fail the check.
flutter analyze --no-fatal-infos
flutter test
