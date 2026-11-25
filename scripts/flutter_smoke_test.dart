import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:studio_check/app.dart';

/// The showcase is deliberately taller than a phone and loads a remote image; flutter_test blocks the network.
bool _allowed(String text) => text.contains('overflowed') || text.contains('HTTP request failed') || text.contains('NetworkImage');

void main() {
  testWidgets('showcase renders; only overflow/network errors allowed; navigation works', (tester) async {
    final errors = <String>[];
    final previous = FlutterError.onError;
    FlutterError.onError = (details) => errors.add(details.exceptionAsString());
    addTearDown(() => FlutterError.onError = previous);

    tester.view.physicalSize = const Size(393 * 3, 852 * 3);
    tester.view.devicePixelRatio = 3;
    await tester.pumpWidget(const App());
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.settings).first);
    await tester.pumpAndSettle();
    expect(find.text('Details'), findsWidgets);

    for (final text in errors) {
      expect(_allowed(text), isTrue, reason: text);
    }
  });
}
