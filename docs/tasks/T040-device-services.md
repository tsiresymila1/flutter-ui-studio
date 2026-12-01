# T040 — Device services

**Status:** done
**Priority:** P1

## Scope
- Three flow blocks: `localNotification` (title/body), `permission` (camera/photos/location/notification/microphone), `imagePicker` (gallery/camera → string variable).
- Codegen: `lib/shared/notifications.dart` (init + show) awaited from `main()`; packages `flutter_local_notifications`, `permission_handler`, `image_picker` added only when used.
- Flow editor: node labels, icons and forms for each block; async flows marked correctly.

## Acceptance criteria
- `device-services.test.ts` verifies generated calls; `scripts/device-services-check.sh` runs real `flutter analyze lib` with no errors from generated code.
- `typecheck`, `lint`, full Vitest suite pass.
