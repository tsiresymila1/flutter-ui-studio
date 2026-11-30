#!/usr/bin/env bash
# Exports the responsive fixture and runs `flutter analyze` on it.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-${TMPDIR:-/tmp}/studio_responsive_check}"
rm -rf "$WORK"; mkdir -p "$WORK"
(cd "$ROOT" && RESPONSIVE_DIR="$WORK/src" npx vitest run src/core/codegen/responsive.test.ts >/dev/null) || exit 1
APP="$WORK/app"
mv "$WORK/src" "$APP"
(cd "$APP" && flutter create . --project-name responsive_check >/dev/null 2>&1 && rm -rf test analysis_options.yaml && flutter pub get >/dev/null 2>&1 && flutter analyze --no-fatal-infos 2>&1 | grep -E "error •|warning •|issues found|No issues found" | head -12)
