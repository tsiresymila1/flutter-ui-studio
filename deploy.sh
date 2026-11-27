#!/usr/bin/env bash
# Runs ON THE SERVER (via ~/bin/deploy-flutter-ui-studio.sh). Pulls an image pushed by scripts/release.sh and restarts it.
# Usage: ./deploy.sh [image-tag]   (default: main)
set -Eeuo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
tag="${1:-main}"
[[ "$tag" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$ ]] || { echo "Invalid image tag: $tag" >&2; exit 1; }

export IMAGE_TAG="$tag"
compose=(docker compose -f "$root/docker-compose.vps.yml")
cd "$root"

"${compose[@]}" config --quiet
for attempt in 1 2 3 4; do
  "${compose[@]}" pull web && break
  [[ $attempt -lt 4 ]] || { echo "pull failed" >&2; exit 1; }
  sleep $((attempt * 10))
done

trap '"${compose[@]}" logs --tail=80 web >&2 || true' ERR
"${compose[@]}" up -d --no-build --pull never --force-recreate --wait --wait-timeout 90 web
trap - ERR

docker image prune --all --force --filter "until=72h" >/dev/null || true
"${compose[@]}" ps
echo "Deployed ghcr.io/tsiresymila1/flutter-ui-studio:$tag"
