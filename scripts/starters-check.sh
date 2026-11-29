#!/usr/bin/env bash
# Exports all 10 starters and compiles each with the real Flutter toolchain.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-${TMPDIR:-/tmp}/studio_starters_check}"
rm -rf "$WORK"
mkdir -p "$WORK"
(cd "$ROOT" && STARTERS_DIR="$WORK/exports" npx vitest run src/core/document/starters.test.ts >/dev/null) || exit 1
for kind in blank auth dashboard commerce gspend todo chat notes fitness recipes; do
  APP="$WORK/$kind"
  cp -R "$WORK/exports/$kind" "$APP"
  (cd "$APP" && flutter create . --project-name "starter_$kind" >/dev/null 2>&1 && rm -rf test analysis_options.yaml && flutter pub get >/dev/null 2>&1)
  echo "=== $kind ==="
  (cd "$APP" && flutter analyze --no-fatal-infos 2>&1 | grep -E "error •|warning •|issues found|No issues found" | head -12)
done
