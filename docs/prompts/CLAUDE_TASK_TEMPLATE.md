# Claude Code — Task Execution Template

Paste this into Claude Code after selecting a task:

```text
You are working on Flutter UI Studio. Read CLAUDE.md, AGENTS.md, docs/PRODUCT.md, docs/ARCHITECTURE.md, and the task file I name.

Task: [TASK_ID]

Rules:
- Implement only this task and its acceptance criteria.
- Inspect current code before changing it.
- Preserve the architecture and document model boundaries.
- Add tests for behavior and regressions.
- Update documentation if schema or behavior changes.
- Do not auto-commit.
- Do not add backend/cloud services unless the task explicitly requires them.

Before coding, provide a short implementation plan and list expected files. Then implement. Run lint, typecheck, and relevant tests. Finish with implemented behavior, changed files, test results, known limitations, and a suggested commit message.
```
