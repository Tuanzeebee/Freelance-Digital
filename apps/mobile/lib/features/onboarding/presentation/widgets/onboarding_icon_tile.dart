import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';

/// Artwork from the bundled lucide-react 0.468.0 paths.
enum OnboardingGlyph {
  laptop,
  bag,
  building,
  shield,
  users,
  network,
  more,
  code,
  music,
  game,
  brain,
  box,
  design,
  phone,
  layers,
  cart,
  store,
  briefcase,
  chart,
  user,
  video,
  share,
  coins;

  String get asset => 'assets/images/onboarding/icon-$name.png';

  Widget image(double size, Color color) => Image.asset(
        asset,
        width: size,
        height: size,
        color: color,
        excludeFromSemantics: true,
      );
}

bool _precached = false;

/// Decodes every onboarding image once, so icons do not pop in when a step
/// first appears.
void precacheOnboardingImages(BuildContext context) {
  if (_precached) return;
  _precached = true;
  for (final path in [
    for (final glyph in OnboardingGlyph.values) glyph.asset,
    for (final name in ['youtube', 'tiktok', 'facebook', 'google', 'review'])
      'assets/images/onboarding/$name.png',
  ]) {
    precacheImage(AssetImage(path), context);
  }
}

class OnboardingIconTile extends StatelessWidget {
  const OnboardingIconTile({
    super.key,
    required this.child,
    required this.size,
    this.selected = false,
  });

  final Widget child;
  final double size;
  final bool selected;

  static Color foreground(bool selected) =>
      selected ? AppColors.primary : AppColors.textPrimary;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          width: size,
          height: size,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: AppColors.primary.withValues(alpha: selected ? 0.12 : 0.065),
            borderRadius: AppRadius.cardSM,
          ),
          child: child,
        ),
      );
}
