# T013 — Styling, typography, colors, and theme tokens

**Status:** done  
**Priority:** P1  
**Depends on:** T007, T012, T016  
**Estimate:** medium

## Objective
Provide consistent styling controls and reusable theme tokens.

## Scope
- Color picker/value input with validated hex/ARGB representation.
- Text style properties: font size, weight, color, alignment, line height.
- Container decoration: background, border, radius, shadow subset.
- Theme tokens for color and typography.
- Apply token to widget property and resolve token in preview.
- Tokens are referenced by `tokenId` (see `ColorValue` / `TextStyleProps` in `docs/EDITOR_MODEL.md`); deleting a referenced token is rejected.
- Extend the T016 serializers and golden fixtures for colors, text styles, decorations, and token output.

## Acceptance criteria
- Style properties serialize and generate correctly.
- Tokens can be created, renamed, and applied.
- Updating token updates all referencing nodes.
- Tests cover token resolution and serialization.

## Claude Code prompt
Implement T013 with typed token references; avoid storing duplicated token values when a node references a token. Update schema docs and fixtures.
