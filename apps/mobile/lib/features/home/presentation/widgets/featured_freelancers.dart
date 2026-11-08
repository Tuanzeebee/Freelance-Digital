import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_shadows.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/utils/design_scale.dart';
import '../../../../shared/widgets/section_header.dart';

/// A single freelancer pill card shown in the "Freelancer nổi bật" row.
class FreelancerPill extends StatelessWidget {
  const FreelancerPill({
    super.key,
    required this.name,
    required this.rating,
    required this.initials,
    required this.statusColor,
  });

  final String name;
  final double rating;
  final String initials;
  final Color statusColor;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: context.sx(108),
      padding: EdgeInsets.symmetric(
        horizontal: context.sx(7),
        vertical: context.sy(6),
      ),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: AppShadows.card,
        border: Border.all(color: AppColors.border.withValues(alpha: 0.6)),
      ),
      child: Row(
        children: <Widget>[
          StatusAvatar(
            initials: initials,
            size: context.ss(32),
            statusColor: statusColor,
          ),
          SizedBox(width: context.sx(7)),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(
                  name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.sized(10, base: AppTypography.labelLG)
                      .copyWith(
                    height: 1,
                  ),
                ),
                const SizedBox(height: 1),
                Row(
                  children: <Widget>[
                    Icon(
                      Icons.star_rounded,
                      size: context.ss(12),
                      color: AppColors.warning,
                    ),
                    const SizedBox(width: 3),
                    Text(
                      rating.toStringAsFixed(1),
                      style:
                          AppTypography.sized(10, base: AppTypography.labelMD)
                              .copyWith(
                        color: AppColors.textPrimary,
                        height: 1,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
