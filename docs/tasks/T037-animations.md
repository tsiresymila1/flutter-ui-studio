# T037 — Animations & transitions

**Status:** done
**Priority:** P1
**Depends on:** T036

## Scope
- Per-widget entrance animation (`animation`: preset none/fade/slideUp/scale + duration), on any widget.
- Per-screen page transition (`pageTransition`: default/fade/slide/scale) used by go_router navigation.
- Codegen: `lib/shared/animations.dart` (entrance wrapper + CustomTransitionPage helper), `pageBuilder` for routes with a transition.
- Canvas: CSS keyframe preview of entrance animations; respects reduced-motion.
- Inspector: Animation section with preset + duration; page transition selector on the screen inspector.

## Acceptance criteria
- Generated Dart compiles with real `flutter analyze` (`scripts/animation-check.sh`): no errors from the generated code.
- Codegen emits the helper once and wraps animated widgets at the right argument.
- `typecheck`, `lint`, full Vitest suite pass.
