import 'package:flutter/material.dart';

import '../app_prefs.dart';

import 'app_colors.dart';

/// Gradient presets used throughout the app.
///
/// Documented in `apps/mobile/DESIGN.md`. Add new gradients here, not inline in widgets.
class AppGradients {
  AppGradients._();

  /// Primary button / FAB / link accent gradient (cobalt blue → cyan).
  static const LinearGradient primary = LinearGradient(
    colors: <Color>[
      AppColors.brandCobalt,
      AppColors.brandCobaltLight,
      AppColors.brandCobaltCyan,
    ],
    stops: <double>[0, 0.45, 1],
    begin: Alignment.centerLeft,
    end: Alignment.centerRight,
  );

  static const LinearGradient cobalt = LinearGradient(
    colors: <Color>[AppColors.brandCobaltDeep, AppColors.brandCobalt],
  );

  static const LinearGradient onboardingAction = LinearGradient(
    colors: [AppColors.primary, AppColors.aiAccent],
  );

  static LinearGradient get quickLoginBackground => LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: [
      AppColors.darkBgStart,
      AppColors.walletNavy,
      AppColors.surfaceSecondary,
    ],
    stops: const [0, 0.26, 0.62],
  );

  static const LinearGradient homeHero = LinearGradient(
    colors: [Color(0xFF061C57), Color(0xFF0344BF), Color(0xFF08235F)],
    begin: Alignment.bottomLeft,
    end: Alignment.topRight,
  );

  /// Veil over the home artwork: white in light mode, Navy Prova in dark
  /// mode so section titles stay readable below the header.
  static LinearGradient get homeBackground => LinearGradient(
    colors: AppPrefs.dark
        ? const [Color(0x99020617), Color(0xE6020617), Color(0xFF020617)]
        : const [Color(0x59FFFFFF), Color(0x35FFFFFF), Color(0x1FFFFFFF)],
    stops: const [0, 0.29, 1],
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
  );

  static LinearGradient get homeBackgroundSimple => LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: [AppColors.secondary, AppColors.surfaceSecondary],
    stops: const [0, 0.46],
  );

  static const LinearGradient wallet = LinearGradient(
    colors: [AppColors.walletNavy, AppColors.darkBgMid],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );

  /// Hero card on home screen (dark navy → deep blue, top-left → bottom-right).
  static const LinearGradient heroDark = LinearGradient(
    colors: <Color>[
      AppColors.gradientDarkStart,
      AppColors.gradientDarkMid,
      AppColors.gradientDarkEnd,
    ],
    stops: <double>[0, 0.45, 1],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );

  /// Onboarding screen background (vertical dark navy → very deep navy).
  static const LinearGradient onboarding = LinearGradient(
    colors: <Color>[
      AppColors.darkBgStart,
      AppColors.darkBgMid,
      AppColors.darkBgEnd,
    ],
    stops: <double>[0, 0.45, 1],
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
  );

  /// NFT banner on NFT Ownership screen.
  static const LinearGradient nftBanner = LinearGradient(
    colors: <Color>[
      AppColors.gradientDarkStart,
      AppColors.gradientDarkMid,
      AppColors.gradientDarkEnd,
    ],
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
