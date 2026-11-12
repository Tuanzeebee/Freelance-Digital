import 'package:flutter/widgets.dart';

/// Spacing scale (base unit = 4px). Documented in `apps/mobile/DESIGN.md`.
class AppSpacing {
  AppSpacing._();

  static const double xs = 4;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 20;
  static const double xxl = 24;
  static const double x3l = 32;
  static const double x4l = 40;
  static const double x5l = 48;

  /// Horizontal screen padding (every screen).
  static const double screenH = 20;

  /// Default card internal padding.
  static const EdgeInsets cardPadding = EdgeInsets.symmetric(
    horizontal: 16,
    vertical: 14,
  );

  /// Gap between top-level sections on a screen.
  static const double sectionGap = 24;

  /// Gap between items inside a list/row.
  static const double itemGap = 12;
}
