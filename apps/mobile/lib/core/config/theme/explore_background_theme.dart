import 'package:flutter/material.dart';

import 'app_colors.dart';

/// Semantic background roles shared by Explore and its two function hubs.
/// A future theme picker can replace this extension without changing widgets.
@immutable
class ExploreBackgroundTheme extends ThemeExtension<ExploreBackgroundTheme> {
  const ExploreBackgroundTheme({
    required this.canvas,
    required this.top,
    required this.bottom,
    required this.ribbon,
  });

  // A getter: the explore neutrals follow light/dark mode.
  static ExploreBackgroundTheme get cobalt => ExploreBackgroundTheme(
    canvas: AppColors.exploreCanvas,
    top: AppColors.exploreAmbientTop,
    bottom: AppColors.exploreAmbientBottom,
    ribbon: AppColors.exploreRibbon,
  );

  factory ExploreBackgroundTheme.fromColorScheme(ColorScheme scheme) {
    Color tint(double alpha) => Color.alphaBlend(
      scheme.primary.withValues(alpha: alpha),
      scheme.surface,
    );
    return ExploreBackgroundTheme(
      canvas: tint(.025),
      top: tint(.09),
      bottom: tint(.04),
      ribbon: tint(.3),
    );
  }

  static ExploreBackgroundTheme of(BuildContext context) {
    final theme = Theme.of(context);
    return theme.extension<ExploreBackgroundTheme>() ??
        ExploreBackgroundTheme.fromColorScheme(theme.colorScheme);
  }

  final Color canvas, top, bottom, ribbon;

  @override
  ExploreBackgroundTheme copyWith({
    Color? canvas,
    Color? top,
    Color? bottom,
    Color? ribbon,
  }) => ExploreBackgroundTheme(
    canvas: canvas ?? this.canvas,
    top: top ?? this.top,
    bottom: bottom ?? this.bottom,
    ribbon: ribbon ?? this.ribbon,
  );

  @override
  ExploreBackgroundTheme lerp(ExploreBackgroundTheme? other, double t) {
    if (other == null) return this;
    return ExploreBackgroundTheme(
      canvas: Color.lerp(canvas, other.canvas, t)!,
      top: Color.lerp(top, other.top, t)!,
      bottom: Color.lerp(bottom, other.bottom, t)!,
      ribbon: Color.lerp(ribbon, other.ribbon, t)!,
    );
  }
}
