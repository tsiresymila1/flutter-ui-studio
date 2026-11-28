# T028 — OpenAPI 3 import

**Status:** done  
**Priority:** P1  
**Depends on:** T027  
**Estimate:** medium

## Objective
Paste an OpenAPI 3 JSON document and get a REST connection with endpoints, inputs and example mocks.

## Scope
- Pure parser `src/core/document/openapi.ts` (servers, paths, operations, parameters, body properties, examples).
- Import dialog in the Connections panel with a preview of what will be created and warnings.
- Parser and UI tests, user guide.

## Acceptance criteria
- One connection + one endpoint per GET/POST/PUT/PATCH/DELETE operation, with typed inputs.
- `operationId` or path-derived names are unique Dart identifiers; example responses become preview mocks.
- Invalid JSON / non-3.x documents are rejected with a clear message; unsupported constructs warn instead of failing.
- `typecheck`, `lint` and the full Vitest suite pass.
