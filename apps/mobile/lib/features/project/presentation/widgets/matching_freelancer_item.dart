import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/utils/design_scale.dart';
import '../../../../shared/widgets/section_header.dart';
import '../../../../shared/widgets/skill_chip.dart';

/// One row inside the "AI Matching – Top freelancer phù hợp" list.
///
/// Layout: rank | avatar | name + (match chip · ★ rating · review count) |
/// price + chevron.
class MatchingFreelancerItem extends StatelessWidget {
  const MatchingFreelancerItem({
    super.key,
    required this.rank,
    required this.name,
    required this.matchPercent,
    required this.rating,
    required this.reviewCount,
    required this.priceLabel,
    required this.initials,
    this.statusColor = AppColors.success,
    this.onTap,
  });

  final int rank;
  final String name;
  final int matchPercent;
  final double rating;
  final int reviewCount;
  final String priceLabel;
  final String initials;
  final Color statusColor;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: context.sy(10)),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: <Widget>[
            SizedBox(
              width: context.sx(22),
              child: Text(
                '$rank',
                textAlign: TextAlign.center,
                style: AppTypography.sized(
                  14,
                  base: AppTypography.headingSM,
                ).copyWith(color: AppColors.textSecondary),
              ),
            ),
            SizedBox(width: context.sx(7)),
            StatusAvatar(
              initials: initials,
              size: context.ss(40),
              statusColor: statusColor,
            ),
            SizedBox(width: context.sx(10)),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Text(
                    name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.sized(
                      12.5,
                      base: AppTypography.headingSM,
                    ),
                  ),
                  SizedBox(height: context.sy(2)),
                  Wrap(
                    spacing: 6,
                    runSpacing: 4,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: <Widget>[
                      MatchScoreChip(percent: matchPercent),
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
                          const Icon(
                            Icons.star_rounded,
                            size: 14,
                            color: AppColors.warning,
                          ),
                          const SizedBox(width: 2),
                          Text(
                            rating.toStringAsFixed(1),
                            style: AppTypography.labelMD.copyWith(
                              color: AppColors.textPrimary,
                            ),
                          ),
                          const SizedBox(width: 4),
                          Text(
                            '($reviewCount)',
                            style: AppTypography.bodySM.copyWith(
                              color: AppColors.textHint,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(
                  priceLabel,
                  style: AppTypography.sized(12, base: AppTypography.labelMD)
                      .copyWith(
                        color: AppColors.textSecondary,
                        fontWeight: FontWeight.w500,
                      ),
                ),
              ],
            ),
            const Icon(
              Icons.chevron_right_rounded,
              size: 20,
              color: AppColors.textHint,
            ),
          ],
        ),
      ),
    );
  }
}
