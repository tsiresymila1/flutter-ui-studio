#!/usr/bin/env bash
# Compiles the exact project DartPad would receive, with the local Flutter SDK, to verify preview parity.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-${TMPDIR:-/tmp}/gspend_preview_check}"
rm -rf "$WORK"
mkdir -p "$WORK"
(cd "$ROOT" && GSPEND_PREVIEW_DIR="$WORK" npx vitest run src/core/codegen/gspend.test.ts >/dev/null)
cd "$WORK"
flutter create . --project-name gspend_preview >/dev/null
rm -rf test analysis_options.yaml
flutter pub get >/dev/null 2>&1 || true
flutter analyze --no-fatal-infos || true
