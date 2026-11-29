# T035 — MCP inversé : Claude Code pilote le studio déployé

**Status:** done
**Priority:** P1
**Depends on:** T034
**Design:** `docs/superpowers/specs/2026-11-29-mcp-inverse-design.md`

## Scope
- MCP Streamable HTTP endpoint (`/api/mcp/server`) with Bearer token auth.
- SSE browser relay (`/api/bridge/stream`) and result channel (`/api/bridge/respond`).
- Seven tools: project status, screen list, project summary, add screen, add widget, rename screen, export project.
- Toolbar control with token input, connection status and copyable `claude mcp add` command.

## Acceptance criteria
- Token required on every endpoint; constant-time comparison; no document stored on the server.
- Tool calls are relayed to the open tab and executed through undoable editor commands.
- Invalid arguments and a disconnected tab produce MCP error content instead of hanging.
- Render, relay, HTTP routes and tool execution are covered by tests.
- `typecheck`, `lint`, full Vitest suite pass.
