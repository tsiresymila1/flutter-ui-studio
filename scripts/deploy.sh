#!/usr/bin/env bash
# Runs ON THE SERVER, from the app directory, after the new code is checked out.
# Installs, builds, then (re)starts the PM2 process. Called by ~/bin/deploy-flutter-ui-studio.sh.
set -euo pipefail
source "$HOME/.nvm/nvm.sh"
cd "$(dirname "$0")/.."

pnpm install --frozen-lockfile
pnpm build

if pm2 describe flutter-ui-studio >/dev/null 2>&1; then
  pm2 reload ecosystem.config.cjs --update-env
else
  pm2 start ecosystem.config.cjs
fi
pm2 save

# Wait for the app to answer before declaring success.
for i in $(seq 1 20); do
  if curl -fsS -o /dev/null http://127.0.0.1:3009/; then
    echo "deploy ok: $(git rev-parse --short HEAD)"
    exit 0
  fi
  sleep 1
done
echo "app did not answer on :3009" >&2
pm2 logs flutter-ui-studio --lines 30 --nostream >&2 || true
exit 1
