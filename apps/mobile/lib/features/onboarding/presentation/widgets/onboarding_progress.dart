import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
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
          child: Column(children: [
            Row(
                children: List.generate(
                    total,
                    (index) => Expanded(
                          child: Container(
                            height: 10,
                            margin: EdgeInsets.only(
                                right: index == total - 1 ? 0 : 5),
                            decoration: BoxDecoration(
                              color: index < step
                                  ? AppColors.primary
                                  : AppColors.borderSoft,
                              borderRadius: BorderRadius.circular(20),
                            ),
                          ),
                        ))),
            const SizedBox(height: 10),
            Text('Bước $step/$total', style: AppTypography.bodyMD),
          ]),
        ),
      );
}
