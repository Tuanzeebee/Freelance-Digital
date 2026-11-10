import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_typography.dart';

class OnboardingProgress extends StatelessWidget {
  const OnboardingProgress({super.key, required this.step, this.total = 5})
      : assert(step > 0 && step <= total);

  final int step;
  final int total;

  @override
  Widget build(BuildContext context) => Semantics(
        label: 'Bước $step/$total',
        child: ExcludeSemantics(
          child: Row(children: [
            Expanded(
              child: Row(children: [
                for (int i = 0; i < total; i++)
                  Expanded(
                    child: Container(
                      height: 8,
                      margin: EdgeInsets.only(right: i == total - 1 ? 0 : 5),
                      decoration: BoxDecoration(
                        color: i < step ? AppColors.primary : AppColors.border,
                        borderRadius: AppRadius.chip,
                      ),
                    ),
                  ),
              ]),
            ),
            const SizedBox(width: 12),
            DecoratedBox(
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.08),
                borderRadius: AppRadius.chip,
              ),
              child: Padding(
                padding:
                    const EdgeInsets.symmetric(horizontal: 11, vertical: 4),
                child: Text('Bước $step/$total',
                    style: AppTypography.labelMD
                        .copyWith(color: AppColors.primary)),
              ),
            ),
          ]),
        ),
      );
}
