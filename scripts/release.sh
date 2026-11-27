#!/usr/bin/env bash
# Builds the image on THIS machine, pushes it to ghcr.io, then (optionally) deploys it on the server by hand.
#   ./scripts/release.sh            build + push, print the deploy command
#   ./scripts/release.sh --deploy   build + push, then deploy over SSH (needs DEPLOY_TARGET=user@host)
# Needs: docker (buildx), the `gh` CLI signed in as tsiresymila1 with the write:packages scope
#   (gh auth refresh -h github.com -s write:packages --user tsiresymila1)
set -Eeuo pipefail

cd "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
image="ghcr.io/tsiresymila1/flutter-ui-studio"
sha="$(git rev-parse --short=12 HEAD)"
[[ -z "$(git status --porcelain)" ]] || echo "warning: uncommitted changes are in the image but not in tag $sha" >&2

gh auth token --user tsiresymila1 | docker login ghcr.io -u tsiresymila1 --password-stdin

# The server is amd64: build for it even on an Apple Silicon Mac.
docker buildx build --platform linux/amd64 --push \
  --tag "$image:$sha" --tag "$image:main" \
  --label "org.opencontainers.image.source=https://github.com/tsiresymila1/flutter-ui-studio" \
  --label "org.opencontainers.image.revision=$(git rev-parse HEAD)" \
  .
echo "Pushed $image:$sha"

if [[ "${1:-}" == "--deploy" ]]; then
  : "${DEPLOY_TARGET:?set DEPLOY_TARGET=user@host}"
  # The server key is limited to ~/bin/deploy-flutter-ui-studio.sh, which takes the image tag.
  ssh "$DEPLOY_TARGET" "$sha"
else
  echo "Deploy on the server:  ssh <user>@<host> $sha     (or: ~/bin/deploy-flutter-ui-studio.sh $sha)"
fi
