import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/config/app_prefs.dart';

class OnboardingProgress extends StatelessWidget {
  const OnboardingProgress({super.key, required this.step, this.total = 5})
    : assert(step > 0 && step <= total);

  final int step;
  final int total;

  @override
  Widget build(BuildContext context) => Semantics(
    label: tr('Bước $step/$total', 'Step $step/$total'),
    child: ExcludeSemantics(
      child: Row(
        children: [
          Expanded(
            // Each step is its own route: fill the new segment on arrival.
            child: TweenAnimationBuilder<double>(
              tween: Tween(begin: step - 1.0, end: step.toDouble()),
              duration: const Duration(milliseconds: 380),
              curve: Curves.easeOutCubic,
              builder: (context, filled, _) => Row(
                children: [
                  for (int i = 0; i < total; i++)
                    Expanded(
                      child: Container(
                        height: 8,
                        margin: EdgeInsets.only(right: i == total - 1 ? 0 : 5),
                        decoration: BoxDecoration(
                          color: AppColors.border,
                          borderRadius: AppRadius.chip,
                        ),
                        alignment: Alignment.centerLeft,
                        child: FractionallySizedBox(
                          widthFactor: (filled - i).clamp(0.0, 1.0),
                          child: DecoratedBox(
                            decoration: BoxDecoration(
                              color: AppColors.primary,
                              borderRadius: AppRadius.chip,
                            ),
                            child: const SizedBox.expand(),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(width: 12),
          DecoratedBox(
            decoration: BoxDecoration(
              color: AppColors.primary.withValues(alpha: 0.08),
              borderRadius: AppRadius.chip,
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 4),
              child: Text(
                tr('Bước $step/$total', 'Step $step/$total'),
                style: AppTypography.labelMD.copyWith(color: AppColors.primary),
              ),
            ),
          ),
        ],
      ),
    ),
  );
}
