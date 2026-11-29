#!/usr/bin/env bash
# Exports the G-Spend starter and runs the real Flutter toolchain on it, to measure what the studio can actually produce.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-${TMPDIR:-/tmp}/gspend_check}"
rm -rf "$WORK"
mkdir -p "$WORK"
(cd "$ROOT" && GSPEND_DIR="$WORK" npx vitest run src/core/codegen/gspend.test.ts >/dev/null)
cd "$WORK"
flutter create . --project-name gspend >/dev/null
flutter pub get >/dev/null
echo "--- flutter analyze ---"
flutter analyze --no-fatal-infos || true
echo "--- flutter test ---"
flutter test || true
