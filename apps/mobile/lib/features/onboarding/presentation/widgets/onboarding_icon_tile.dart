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
  share;

  Widget image(double size, Color color) => Image.asset(
        'assets/images/onboarding/icon-$name.png',
        width: size,
        height: size,
        color: color,
        excludeFromSemantics: true,
      );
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
        child: Container(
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
