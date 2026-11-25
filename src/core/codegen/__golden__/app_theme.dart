import 'package:flutter/material.dart';

/// App-level Material theme, derived from a single seed color.
abstract final class AppTheme {
  static const Color seedColor = Color(0xFF6750A4);
  static const ThemeMode themeMode = ThemeMode.system;

  static ThemeData light() => _build(Brightness.light);
  static ThemeData dark() => _build(Brightness.dark);

  static ThemeData _build(Brightness brightness) => ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(seedColor: seedColor, brightness: brightness),
        fontFamily: 'Inter',
      );
}
