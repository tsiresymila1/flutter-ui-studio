# Deployment Notes (4 GB VPS)

## MVP deployment
- Next.js application behind Caddy reverse proxy.
- No Flutter Android/iOS build pipeline on the 4 GB VPS.
- Local-first editor; no database required until accounts/cloud projects are introduced.
- Use systemd or a process manager to run the Next.js production server.
- Keep build and runtime memory usage in mind; avoid concurrent heavy builds.

## Build and run
```bash
pnpm install --frozen-lockfile
pnpm build
PORT=3000 pnpm start          # Next.js production server (listens on 3000)
```
Requires Node.js 20.9+. No environment variables are needed for the local-first MVP.

### Caddy
```caddyfile
studio.example.com {
  encode zstd gzip
  reverse_proxy 127.0.0.1:3000
}
```
Caddy obtains and renews HTTPS certificates automatically.

### systemd
```ini
[Unit]
Description=Flutter UI Studio
After=network.target

[Service]
WorkingDirectory=/srv/flutter-ui-studio
ExecStart=/usr/bin/pnpm start
Environment=NODE_ENV=production PORT=3000
Restart=on-failure
User=studio

[Install]
WantedBy=multi-user.target
```
Logs: `journalctl -u flutter-ui-studio -f` (Caddy access logs via its own unit).

### Preview archive route
`POST/GET /api/preview` keeps the tar archive that DartPad downloads for the Flutter preview in process memory (15 min, 4 MB, 50 entries, CORS `*`). Run a single Node process (the systemd/Docker setups above) and keep `/api/preview` reachable by browsers. No database or env var is needed.

### Browser-side dependency
The Monaco code viewer loads its assets from a CDN at runtime. If outbound CDN access is blocked, the code panel falls back to a plain read-only view automatically.

## Later services
When backend features are required, add a separate Hono API and PostgreSQL. Do not add Redis until a concrete queue/cache/session requirement exists.

## Operational checklist
- HTTPS through Caddy
- Environment variables stored outside repository
- Regular OS and dependency updates
- Basic health endpoint and logs
- Backups if server-side project storage is introduced

## Manual release (no GitHub Actions deploy)
The workflow `.github/workflows/check.yml` only runs lint/typecheck/tests on demand. The image is built on your machine and pushed to ghcr.io; the server pulls it:
1. Once: `gh auth refresh -h github.com -s write:packages --user tsiresymila1` (the token needs `write:packages`).
2. `pnpm release` builds `linux/amd64`, pushes `ghcr.io/tsiresymila1/flutter-ui-studio:<sha>` and `:main`, and prints the deploy command.
3. Deploy on the server: `ssh <user>@<host> <sha>` (forced command `~/bin/deploy-flutter-ui-studio.sh`, which runs `deploy.sh`), or `DEPLOY_TARGET=user@host pnpm release -- --deploy` to do both steps at once.
