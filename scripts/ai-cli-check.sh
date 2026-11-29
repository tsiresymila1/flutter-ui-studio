#!/usr/bin/env bash
# Smoke-tests the local agent CLIs used by the AI panel. Run manually; no network services required except the
# provider's own credentials/login.
set -uo pipefail
PROMPT='Reply with only this JSON and nothing else: {"ok":true}'
FAILED=0

check() {
  local name="$1" bin="$2"; shift 2
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "$name: absent (skipped)"
    return
  fi
  echo "=== $name ==="
  local out
  out=$("$bin" "$@" "$PROMPT" 2>&1)
  if printf '%s' "$out" | grep -q '{"ok":true}'; then
    echo "ok"
  else
    echo "failed: $(printf '%s' "$out" | tail -5)"
    FAILED=1
  fi
}

MODEL="${AI_MODEL:-opencode/hy4-flash-free}"
check "OpenCode ($MODEL)" "${OPENCODE_BIN:-opencode}" run --model "$MODEL"
check "Claude Code" "${CLAUDE_BIN:-claude}" -p
check "Codex CLI" "${CODEX_BIN:-codex}" exec --color never -o /dev/null
exit "$FAILED"
