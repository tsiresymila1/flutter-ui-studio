# T034 — Ten full templates and generative AI

**Status:** done  
**Priority:** P1  
**Depends on:** T033  
**Estimate:** large

## Scope
- Ten starters: blank, auth, dashboard, commerce, gspend, todo, chat, notes, fitness, recipes. Five full apps built from a shared declarative builder with CRUD functions, persistent state, navigation and JSON-bound lists.
- Ten SVG thumbnails in `public/templates/` and a visual template picker in the New project dialog.
- AI assistant: providers Ollama (local), OpenAI-compatible, Anthropic Claude API and local Claude/Codex/OpenCode CLIs via `AI_PROVIDER` (`opencode-cli` uses `opencode/hy4-flash-free` by default); `/api/ai` with `generate` and `explain` modes; strict JSON screen spec validated before applying. MCP stdio bridge (`MCP_COMMAND` / `MCP_ARGS`) exposes tools in the panel through `/api/mcp`.
- Scripts: `scripts/starters-check.sh` compiles all ten exports with Flutter.

## Acceptance criteria
- All ten starters parse, export and compile with `flutter analyze` (no errors from the studio).
- The New project dialog shows a thumbnail for each of the ten templates.
- The AI panel reaches a local Ollama instance or a configured API, and refuses an invalid screen spec without modifying the document.
- `typecheck`, `lint`, full Vitest suite pass.

## Notes
The AI provider key lives only in the server environment. Local Ollama is refused from a remote browser; a remote provider is an explicit opt-in.
