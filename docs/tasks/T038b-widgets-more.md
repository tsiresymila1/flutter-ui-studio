# T038b — Additional widgets (FlutterFlow parity)

**Status:** done

## Scope
Added six more widgets with real Dart generation, canvas preview and codegen tests:
- `PageView` → `PageView(children: [...])`
- `TabBar` → `DefaultTabController` + `TabBar` + `TabBarView`
- `WebView` → `WebViewWidget(controller: WebViewController()..loadRequest(Uri.parse(url)))`
- `VideoPlayer` → `VideoPlayer(VideoPlayerController.networkUrl(Uri.parse(url)))`
- `Badge` and `Chip` were added earlier in T038.

## Acceptance criteria
- `widgets-extra.test.ts` verifies codegen output; `scripts/widgets-more-check.sh` runs real `flutter analyze lib` with no errors.
- `typecheck`, `lint`, full Vitest suite pass.
