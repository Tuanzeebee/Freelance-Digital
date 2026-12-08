import 'package:flutter/material.dart';

import 'app_colors.dart';

/// Text styles for Prova — the single type ramp for the app.
///
/// Fonts are bundled (`pubspec.yaml` → `fonts:`), so every style renders in
/// the right family from the first frame. Sizes are fixed logical pixels and
/// follow the system text-size setting; never multiply them by screen width.
/// Documented in `apps/mobile/DESIGN.md`. Use these styles (or `AppText`)
/// from widgets — never hard-code a TextStyle.
///
/// Styles carrying a neutral colour are getters: the colour follows light or
/// dark mode (ADR-066), so they are not `const`.
class AppTypography {
  AppTypography._();

  /// Body, label, price.
  static const String sans = 'Inter';

  /// Display and headings.
  static const String display = 'PlusJakartaSans';

  /// Token id, wallet address, tx hash.
  static const String monoFamily = 'JetBrainsMono';

  // Even leading keeps text optically centred in buttons, chips and rows.
  static const _even = TextLeadingDistribution.even;
  static const _tabular = [FontFeature.tabularFigures()];

  /// Every font size the app uses. Plus Jakarta Sans from 17 up, Inter below.
  static const List<double> ramp = [11, 12, 13, 14, 15, 16, 17, 20, 24, 32];

  /// Ramp style nearest to [size], for screens laid out from a reference
  /// image: they pass the size they measured and get a ramp size, family and
  /// spacing back. Colour, weight and height come from [base]. New widgets
  /// use the named styles below (or `AppText`) instead.
  static TextStyle sized(double size, {TextStyle? base}) {
    base ??= bodyMD;
    var step = ramp.first;
    for (final s in ramp) {
      if ((s - size).abs() < (step - size).abs()) step = s;
    }
    final heading = step >= 17;
    return base.copyWith(
      fontFamily: base.fontFamily == monoFamily
          ? monoFamily
          : (heading ? display : sans),
      fontSize: step,
      letterSpacing: heading ? -step / 60 : (step <= 12 ? 0.1 : 0),
    );
  }

  // ── Display ─────────────────────────────────────────
  static TextStyle get displayLarge => TextStyle(
    fontFamily: display,
    fontSize: 32,
    fontWeight: FontWeight.w800,
    height: 1.2,
    letterSpacing: -0.6,
    leadingDistribution: _even,
    color: AppColors.textPrimary,
  );

  // ── Heading ─────────────────────────────────────────
  static TextStyle get headingXL => TextStyle(
    fontFamily: display,
    fontSize: 24,
    fontWeight: FontWeight.w700,
    height: 1.25,
    letterSpacing: -0.4,
    leadingDistribution: _even,
    color: AppColors.textPrimary,
  );

  static TextStyle get headingLG => TextStyle(
    fontFamily: display,
    fontSize: 20,
    fontWeight: FontWeight.w700,
    height: 1.3,
    letterSpacing: -0.3,
    leadingDistribution: _even,
    color: AppColors.textPrimary,
  );

  static TextStyle get headingMD => TextStyle(
    fontFamily: display,
    fontSize: 17,
    fontWeight: FontWeight.w700,
    height: 1.35,
    letterSpacing: -0.2,
    leadingDistribution: _even,
    color: AppColors.textPrimary,
  );

  static TextStyle get headingSM => TextStyle(
    fontFamily: display,
    fontSize: 15,
    fontWeight: FontWeight.w600,
    height: 1.4,
    letterSpacing: -0.1,
    leadingDistribution: _even,
    color: AppColors.textPrimary,
  );

  // ── Body ────────────────────────────────────────────
  static TextStyle get bodyLG => TextStyle(
    fontFamily: sans,
    fontSize: 16,
    fontWeight: FontWeight.w400,
    height: 1.5,
    leadingDistribution: _even,
    color: AppColors.textPrimary,
  );

  static TextStyle get bodyMD => TextStyle(
    fontFamily: sans,
    fontSize: 14,
    fontWeight: FontWeight.w400,
    height: 1.45,
    leadingDistribution: _even,
    color: AppColors.textSecondary,
  );

  static TextStyle get bodySM => TextStyle(
    fontFamily: sans,
    fontSize: 12,
    fontWeight: FontWeight.w400,
    height: 1.4,
    letterSpacing: 0.1,
    leadingDistribution: _even,
    color: AppColors.textSecondary,
  );

  // ── Label / metadata ────────────────────────────────
  static TextStyle get labelLG => TextStyle(
    fontFamily: sans,
    fontSize: 14,
    fontWeight: FontWeight.w600,
    height: 1.3,
    leadingDistribution: _even,
    color: AppColors.textPrimary,
  );

  static TextStyle get labelMD => TextStyle(
    fontFamily: sans,
    fontSize: 12,
    fontWeight: FontWeight.w600,
    height: 1.3,
    letterSpacing: 0.1,
    leadingDistribution: _even,
    color: AppColors.textSecondary,
  );

  static TextStyle get labelSM => TextStyle(
    fontFamily: sans,
    fontSize: 11,
    fontWeight: FontWeight.w600,
    height: 1.3,
    letterSpacing: 0.2,
    leadingDistribution: _even,
    color: AppColors.textSecondary,
  );

  // ── Price / amount (always primary, bold, tabular digits) ──
  static const TextStyle price = TextStyle(
    fontFamily: sans,
    fontSize: 16,
    fontWeight: FontWeight.w700,
    height: 1.3,
    letterSpacing: -0.2,
    leadingDistribution: _even,
    fontFeatures: _tabular,
    color: AppColors.primary,
  );

  static const TextStyle priceSmall = TextStyle(
    fontFamily: sans,
    fontSize: 13,
    fontWeight: FontWeight.w700,
    height: 1.3,
    leadingDistribution: _even,
    fontFeatures: _tabular,
    color: AppColors.primary,
  );

  // ── Monospace (token id, wallet address, tx hash) ──
  static TextStyle get mono => TextStyle(
    fontFamily: monoFamily,
    fontSize: 13,
    fontWeight: FontWeight.w500,
    height: 1.4,
    leadingDistribution: _even,
    color: AppColors.textPrimary,
  );

  static TextStyle get monoSM => TextStyle(
    fontFamily: monoFamily,
    fontSize: 11,
    fontWeight: FontWeight.w500,
    height: 1.4,
    leadingDistribution: _even,
    color: AppColors.textSecondary,
  );
}
