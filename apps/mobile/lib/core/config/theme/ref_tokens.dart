import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'app_typography.dart';

/// Values copied from the reference screens (Home, Product detail) so new
/// screens match them exactly. Documented in `docs/ui/MOBILE_PORT_REFERENCE.md`.
abstract final class RefTokens {
  static const blue = Color(0xFF0067FF);
  static const ctaBlue = Color(0xFF0B67FF);
  static const ink = Color(0xFF071330);
  static const muted = Color(0xFF7281A0);
  static const cardMeta = Color(0xFF657596);
  static const iconMuted = Color(0xFF68799B);
  static const hint = Color(0xFF9DAAC3);
  static const strike = Color(0xFF98A5BF);
  static const chipText = Color(0xFF485B7F);
  static const chipBg = Color(0xFFF5F7FB);
  static const chipBorder = Color(0xFFE8EDF6);
  static const searchFill = Color(0xFFF8FAFE);
  static const searchBorder = Color(0xFFDCE3F0);
  static const cardBorder = Color(0xFFEDF0F7);
  static const thumbBg = Color(0xFFEDF1FA);
  static const headerButtonBg = Color(0xFFFAFBFD);
  static const tonalBg = Color(0xFFF5F7FB);
  static const panelBg = Color(0xFFEBF3FF);
  static const panelIconBg = Color(0xFFDCEBFF);
  static const tagBg = Color(0xFFF0F3F9);
  static const tagText = Color(0xFF536589);
  static const successBg = Color(0xFFE4F9EF);
  static const successText = Color(0xFF00A875);
  static const successInk = Color(0xFF087B48);
  static const outlineBorder = Color(0xFF8FBDFF);
  static const statDivider = Color(0xFFE5EAF3);
  static const barBorder = Color(0xFFF0F3F8);

  // Not in the template; owner chose the app's warning/error colours (08/11).
  static const warnBg = Color(0xFFFFF4DC);
  static const warnText = Color(0xFF8A5300);
  static const danger = Color(0xFFEF4444);

  /// Widest content, as Welcome and Login cap it.
  static const maxWidth = 430.0;

  /// Geometry scale of a reference frame [frame] wide (354 Home, 353 Detail),
  /// capped at [maxWidth]. Font sizes are never scaled.
  static double scale(BuildContext context, {double frame = 354}) =>
      math.min(MediaQuery.sizeOf(context).width, maxWidth) / frame;

  /// Grows a fixed control height with large system text, as Home does.
  static double textGrow(BuildContext context) =>
      math.max(1, MediaQuery.textScalerOf(context).scale(1) / 1.5);

  /// Product detail's text helper: `sized(size)` with weight, colour, height.
  static TextStyle text(double size,
          {FontWeight weight = FontWeight.w400,
          Color color = ink,
          double height = 1.3}) =>
      AppTypography.sized(size)
          .copyWith(fontWeight: weight, color: color, height: height);
}
