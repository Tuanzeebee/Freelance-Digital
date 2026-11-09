import 'package:flutter/material.dart';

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
