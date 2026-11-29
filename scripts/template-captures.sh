#!/usr/bin/env bash
# Real renders of the ten starters: export -> Flutter Web build -> headless Chrome screenshot.
# Usage: bash scripts/template-captures.sh [work-dir] [output-dir]
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-${TMPDIR:-/tmp}/studio_template_captures}"
OUT="${2:-$ROOT/exports/template-captures-real}"
CHROME="${CHROME_BIN:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
SHOT="python3 $ROOT/scripts/chrome-shot.py"
export CHROME_SHOT_TIMEOUT="${CHROME_SHOT_TIMEOUT:-90}"

rm -rf "$WORK"
mkdir -p "$WORK" "$OUT"
(cd "$ROOT" && STARTERS_DIR="$WORK/exports" npx vitest run src/core/document/starters.test.ts >/dev/null) || exit 1

KINDS=(blank auth dashboard commerce gspend todo chat notes fitness recipes)
LABELS=(Blank "Login screen" Dashboard "Product grid" "G-Spend" Tasks "Chat app" "Notes app" "Workout tracker" "Recipes")
PORT=9130

for i in "${!KINDS[@]}"; do
  kind="${KINDS[$i]}"
  app="$WORK/$kind"
  cp -R "$WORK/exports/$kind" "$app"
  echo "=== $kind ==="
  if ! (cd "$app" && flutter create . --project-name "shot_$kind" >/dev/null 2>&1 && flutter pub get >/dev/null 2>&1 && flutter build web --release 2>&1 | tail -2); then
    echo "$kind: build failed"
    continue
  fi
  python3 -m http.server --directory "$app/build/web" "$PORT" >/dev/null 2>&1 & server=$!
  sleep 2
  capture() {
    $SHOT "$CHROME" --headless=new --disable-gpu --no-sandbox --hide-scrollbars \
      --user-data-dir="$WORK/chrome-$kind-$2" --window-size=393,852 --virtual-time-budget="$1" \
      --screenshot="$OUT/$kind.png" "http://127.0.0.1:$PORT/" >/dev/null 2>&1
  }
  capture 30000 1
  mean=$(identify -format '%[fx:mean]' "$OUT/$kind.png" 2>/dev/null || echo 1)
  if awk -v m="$mean" 'BEGIN { exit !(m > 0.9) }'; then
    echo "$kind: blank frame, retrying"
    capture 60000 2
  fi
  kill "$server" 2>/dev/null
  identify -format '%wx%h (mean %[fx:mean])\n' "$OUT/$kind.png" 2>/dev/null || echo "$kind: capture failed"
  PORT=$((PORT + 1))
done

args=(-background '#0e0f12' -fill '#e7e9ee' -font /System/Library/Fonts/Supplemental/Arial.ttf -pointsize 16)
for i in "${!KINDS[@]}"; do
  args+=(-label "${LABELS[$i]}" "$OUT/${KINDS[$i]}.png")
done
magick montage "${args[@]}" -tile 5x2 -geometry 393x852+8+8 -gravity center "$OUT/contact-sheet.png"
echo "contact sheet: $OUT/contact-sheet.png"
