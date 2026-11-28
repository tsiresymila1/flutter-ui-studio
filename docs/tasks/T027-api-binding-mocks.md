# T027 — API response binding and preview mocks

**Status:** done  
**Priority:** P1  
**Depends on:** T008, T016  
**Estimate:** medium

## Objective
Phase 1 of the "complete apps" program: make API data usable without a long flow chain and make Preview work without a backend.

## Scope
- `HttpSpec` / `EndpointSpec.result`: ≤ 8 `{ variableId, path }` reads from a response body.
- `decodeJsonSafe` + `json*At` helpers; non-JSON bodies keep the variables unchanged.
- `EndpointDefinition.mockBody`: JSON returned with status 200 by the generated client when `previewMocks` is on (Preview only).
- Inspector controls for both; docs and tests.

## Acceptance criteria
- A response binding exports `ref.read(vProvider.notifier).set(jsonStringAt(decoded…))` and needs no Parse JSON block.
- Validation refuses a bad JSON path or a missing variable; variable deletion is blocked by the usage scan.
- A mock body appears only with `previewMocks: true`; a real export still calls `http.*`.
- `typecheck`, `lint` and the full Vitest suite pass.
