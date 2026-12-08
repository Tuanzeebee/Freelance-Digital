import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'app_colors.dart';
import 'app_typography.dart';
import 'explore_background_theme.dart';

/// Root theme for the Prova app. Documented in `apps/mobile/DESIGN.md`.
class AppTheme {
  AppTheme._();

  static ThemeData light() => _build(Brightness.light);

  /// Navy Prova dark mode (ADR-066). The neutral `AppColors` already hold
  /// their dark values whenever this theme is the active one.
  static ThemeData dark() => _build(Brightness.dark);

  static ThemeData _build(Brightness brightness) {
    final dark = brightness == Brightness.dark;
    final ColorScheme scheme = ColorScheme(
      brightness: brightness,
      primary: AppColors.primary,
      onPrimary: AppColors.textOnDark,
      secondary: AppColors.secondary,
      onSecondary: AppColors.textOnDark,
      surface: AppColors.surface,
      onSurface: AppColors.textPrimary,
      error: AppColors.error,
      onError: AppColors.textOnDark,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      fontFamily: AppTypography.sans,
      colorScheme: scheme,
      extensions: const [ExploreBackgroundTheme.cobalt],
      scaffoldBackgroundColor: AppColors.backgroundLight,
      cardColor: AppColors.surface,
      dividerColor: AppColors.divider,
      splashFactory: InkRipple.splashFactory,
      appBarTheme: AppBarTheme(
        backgroundColor: AppColors.surface,
        foregroundColor: AppColors.textPrimary,
        elevation: 0,
        centerTitle: true,
        titleTextStyle: AppTypography.headingLG,
        systemOverlayStyle: SystemUiOverlayStyle(
          statusBarColor: Colors.transparent,
          statusBarIconBrightness: dark ? Brightness.light : Brightness.dark,
          statusBarBrightness: brightness,
        ),
        iconTheme: const IconThemeData(color: AppColors.textPrimary, size: 22),
      ),
      bottomNavigationBarTheme: const BottomNavigationBarThemeData(
        backgroundColor: AppColors.surface,
        selectedItemColor: AppColors.primary,
        unselectedItemColor: AppColors.textHint,
        elevation: 8,
        type: BottomNavigationBarType.fixed,
        showUnselectedLabels: true,
      ),
      // Every slot is filled so Material widgets (tabs, dialogs, chips,
      // inputs) never fall back to Material's own sizes.
      textTheme: const TextTheme(
        displayLarge: AppTypography.displayLarge,
        displayMedium: AppTypography.headingXL,
        displaySmall: AppTypography.headingLG,
        headlineLarge: AppTypography.headingXL,
        headlineMedium: AppTypography.headingLG,
        headlineSmall: AppTypography.headingMD,
        titleLarge: AppTypography.headingMD,
        titleMedium: AppTypography.headingSM,
        titleSmall: AppTypography.labelLG,
        bodyLarge: AppTypography.bodyLG,
        bodyMedium: AppTypography.bodyMD,
        bodySmall: AppTypography.bodySM,
        labelLarge: AppTypography.labelLG,
        labelMedium: AppTypography.labelMD,
        labelSmall: AppTypography.labelSM,
      ),
    );
  }
}
