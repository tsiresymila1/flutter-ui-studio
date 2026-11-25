# T012 — Layout widget behavior and validation

**Status:** done  
**Priority:** P1  
**Depends on:** T002, T004, T008, T016  
**Estimate:** large

## Objective
Improve preview and validation for Flutter's common layout widgets.

## Scope
- Row/Column main and cross axis alignment.
- Padding, SizedBox, Align, Center, Container.
- Expanded/Flexible parent constraints.
- Stack and Positioned (implement the tier-2 layout widgets from `docs/EDITOR_MODEL.md`: Center, Align, Stack, Positioned, Expanded, Flexible, Spacer).
- Diagnostics for unsupported combinations and likely overflow/unbounded-constraint cases.
- Extend the T016 generators and golden fixtures for every widget/prop added here.
- Record known canvas-vs-Flutter fidelity gaps in `docs/LAYOUT_ENGINE.md`.

## Acceptance criteria
- Supported properties render consistently in preview.
- Invalid parent constraints show actionable diagnostics.
- Layout property changes update preview.
- Unit tests cover layout validator and representative render cases.

## Claude Code prompt
Implement T012 from `docs/LAYOUT_ENGINE.md`. Avoid adding CSS behavior that cannot be represented in Flutter. Add diagnostics for cases that cannot be previewed faithfully.
