import 'package:flutter/material.dart';

import '../../core/config/theme/app_colors.dart';
import '../../core/config/theme/app_radius.dart';
import '../../core/config/theme/app_typography.dart';
import '../../core/config/app_prefs.dart';

/// Pill chip showing a skill keyword ("Figma", "UI/UX Design", …) on the
/// project detail screen.
class SkillChip extends StatelessWidget {
  const SkillChip({super.key, required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: AppColors.primary.withValues(alpha: 0.08),
        borderRadius: AppRadius.chip,
        border: Border.all(color: AppColors.primary.withValues(alpha: 0.18)),
      ),
      child: Text(
        label,
        style: AppTypography.labelMD.copyWith(color: AppColors.primary),
      ),
    );
  }
}

/// Subtle category badge ("Thiết kế") in primary-tinted background.
class CategoryBadge extends StatelessWidget {
  const CategoryBadge({super.key, required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
      decoration: BoxDecoration(
        color: AppColors.primary.withValues(alpha: 0.10),
        borderRadius: AppRadius.badge,
      ),
      child: Text(
        label,
        style: AppTypography.labelMD.copyWith(color: AppColors.primary),
      ),
    );
  }
}

/// Coloured pill showing "98% phù hợp"-style match score.
class MatchScoreChip extends StatelessWidget {
  const MatchScoreChip({super.key, required this.percent});

  final int percent;

  @override
  Widget build(BuildContext context) {
    final Color color = AppColors.matchScoreColor(percent);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: AppRadius.badge,
      ),
      child: Text(
        tr('$percent% phù hợp', '$percent% match'),
        style: AppTypography.labelSM.copyWith(color: color),
      ),
    );
  }
}
