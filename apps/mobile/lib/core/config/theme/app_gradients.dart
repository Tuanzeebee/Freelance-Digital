import 'package:flutter/material.dart';

import 'app_colors.dart';

/// Gradient presets used throughout the app.
///
/// Sourced from `DESIGNMobile.md`. Do not introduce ad-hoc gradients in widgets.
class AppGradients {
  AppGradients._();

  /// Primary button / FAB / link accent gradient (blue → violet).
  static const LinearGradient primary = LinearGradient(
    colors: <Color>[AppColors.gradientStart, AppColors.gradientEnd],
    begin: Alignment.centerLeft,
    end: Alignment.centerRight,
  );

  /// Hero card on home screen (dark navy → deep violet, top-left → bottom-right).
  static const LinearGradient heroDark = LinearGradient(
    colors: <Color>[AppColors.gradientDarkStart, AppColors.gradientDarkEnd],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );

  /// Onboarding screen background (vertical dark navy → very deep purple).
  static const LinearGradient onboarding = LinearGradient(
    colors: <Color>[Color(0xFF070B2D), Color(0xFF1A0A3D)],
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
  );

  /// NFT banner on NFT Ownership screen.
  static const LinearGradient nftBanner = LinearGradient(
    colors: <Color>[Color(0xFF1A1F5E), Color(0xFF3B2080)],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );

  /// Subtle card accent gradient (rarely used).
  static const LinearGradient cardAccent = LinearGradient(
    colors: <Color>[AppColors.gradientStart, AppColors.gradientEnd],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );
}
