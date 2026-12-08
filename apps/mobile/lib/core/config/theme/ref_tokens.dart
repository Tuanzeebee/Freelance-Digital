import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../app_prefs.dart';

import 'app_typography.dart';

/// Values copied from the reference screens (Home, Product detail) so new
/// screens match them exactly. Documented in `docs/ui/MOBILE_PORT_REFERENCE.md`.
/// Neutral tokens are getters with a dark value (ADR-066).
abstract final class RefTokens {
  static const blue = Color(0xFF0067FF);
  static const ctaBlue = Color(0xFF0B67FF);
  static Color get ink =>
      AppPrefs.dark ? const Color(0xFFF1F5F9) : const Color(0xFF071330);
  static Color get muted =>
      AppPrefs.dark ? const Color(0xFF94A3B8) : const Color(0xFF7281A0);
  static Color get cardMeta =>
      AppPrefs.dark ? const Color(0xFF94A3B8) : const Color(0xFF657596);
  static Color get iconMuted =>
      AppPrefs.dark ? const Color(0xFF94A3B8) : const Color(0xFF68799B);
  static Color get hint =>
      AppPrefs.dark ? const Color(0xFF64748B) : const Color(0xFF9DAAC3);
  static Color get strike =>
      AppPrefs.dark ? const Color(0xFF64748B) : const Color(0xFF98A5BF);
  static Color get chipText =>
      AppPrefs.dark ? const Color(0xFFCBD5E1) : const Color(0xFF485B7F);
  static Color get chipBg =>
      AppPrefs.dark ? const Color(0xFF1E293B) : const Color(0xFFF5F7FB);
  static Color get chipBorder =>
      AppPrefs.dark ? const Color(0xFF1E293B) : const Color(0xFFE8EDF6);
  static Color get searchFill =>
      AppPrefs.dark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFE);
  static Color get searchBorder =>
      AppPrefs.dark ? const Color(0xFF1E293B) : const Color(0xFFDCE3F0);
  static Color get cardBorder =>
      AppPrefs.dark ? const Color(0xFF1E293B) : const Color(0xFFEDF0F7);
  static Color get thumbBg =>
      AppPrefs.dark ? const Color(0xFF1E293B) : const Color(0xFFEDF1FA);
  static Color get headerButtonBg =>
      AppPrefs.dark ? const Color(0xFF0F172A) : const Color(0xFFFAFBFD);
  static Color get tonalBg =>
      AppPrefs.dark ? const Color(0xFF1E293B) : const Color(0xFFF5F7FB);
  static Color get panelBg =>
      AppPrefs.dark ? const Color(0xFF10204A) : const Color(0xFFEBF3FF);
  static Color get panelIconBg =>
      AppPrefs.dark ? const Color(0xFF1E3A6E) : const Color(0xFFDCEBFF);
  static Color get tagBg =>
      AppPrefs.dark ? const Color(0xFF1E293B) : const Color(0xFFF0F3F9);
  static Color get tagText =>
      AppPrefs.dark ? const Color(0xFFCBD5E1) : const Color(0xFF536589);
  static Color get successBg =>
      AppPrefs.dark ? const Color(0xFF0B2E22) : const Color(0xFFE4F9EF);
  static const successText = Color(0xFF00A875);
  static Color get successInk =>
      AppPrefs.dark ? const Color(0xFF34D399) : const Color(0xFF087B48);
  static const outlineBorder = Color(0xFF8FBDFF);
  static Color get statDivider =>
      AppPrefs.dark ? const Color(0xFF1E293B) : const Color(0xFFE5EAF3);
  static Color get barBorder =>
      AppPrefs.dark ? const Color(0xFF1E293B) : const Color(0xFFF0F3F8);

  // Not in the template; owner chose the app's warning/error colours (08/11).
  static Color get warnBg =>
      AppPrefs.dark ? const Color(0xFF3A2A0A) : const Color(0xFFFFF4DC);
  static Color get warnText =>
      AppPrefs.dark ? const Color(0xFFFBBF24) : const Color(0xFF8A5300);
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
  static TextStyle text(
    double size, {
    FontWeight weight = FontWeight.w400,
    Color? color,
    double height = 1.3,
  }) => AppTypography.sized(
    size,
  ).copyWith(fontWeight: weight, color: color ?? ink, height: height);
}
