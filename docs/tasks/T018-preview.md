# T018 — Flutter Web preview integration (MVP+)

**Status:** todo  
**Priority:** P2  
**Depends on:** T016, T017  
**Estimate:** large

## Objective
Offer a real Flutter preview for projects that need fidelity beyond the React canvas approximation.

## Scope
- Define preview adapter boundary.
- Compile/run preview in a separate isolated environment or supported remote worker.
- Display loading, compile errors, runtime errors, and retry state.
- Keep preview optional and avoid bundling full Flutter SDK into the 4 GB app server.

## Acceptance criteria
- Preview service is isolated from editor process.
- User code is not executed unsafely in the main app context.
- Build resource constraints are documented.
- Preview failures do not break editor state.

## Claude Code prompt
Design and implement only the preview adapter and safe integration boundary first. Do not attempt Android/iOS builds on the 4 GB VPS. Document infrastructure requirements before adding a worker.
