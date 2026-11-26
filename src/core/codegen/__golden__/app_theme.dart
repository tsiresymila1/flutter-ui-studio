import 'package:flutter/material.dart';

/// App-level Material theme: a seed color per mode, with single color roles replaced where the design asks for it.
abstract final class AppTheme {
  static const Color seedColor = Color(0xFF6750A4);
  static const ThemeMode themeMode = ThemeMode.system;

  static ThemeData light() => _build(ColorScheme.fromSeed(seedColor: seedColor, brightness: Brightness.light));
  static ThemeData dark() => _build(ColorScheme.fromSeed(seedColor: seedColor, brightness: Brightness.dark));

  static ThemeData _build(ColorScheme colorScheme) => ThemeData(
        useMaterial3: true,
        colorScheme: colorScheme,
        fontFamily: 'Inter',
      );
}
