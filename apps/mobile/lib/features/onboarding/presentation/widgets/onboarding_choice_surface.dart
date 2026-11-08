import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';

/// Common accessible selection state for onboarding choices.
class OnboardingChoiceSurface extends StatelessWidget {
  const OnboardingChoiceSurface(
      {super.key,
      required this.selected,
      required this.onTap,
      required this.child});

  final bool selected;
  final VoidCallback onTap;
  final Widget child;

  @override
  Widget build(BuildContext context) => Semantics(
        selected: selected,
        inMutuallyExclusiveGroup: true,
        child: Material(
          color: selected
              ? AppColors.primary.withValues(alpha: 0.055)
              : AppColors.surface,
          shape: RoundedRectangleBorder(
            borderRadius: AppRadius.cardMD,
            side: BorderSide(
                color: selected ? AppColors.primary : AppColors.border),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(onTap: onTap, child: child),
        ),
      );
}
