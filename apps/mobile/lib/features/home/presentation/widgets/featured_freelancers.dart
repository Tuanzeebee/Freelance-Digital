import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_shadows.dart';
import '../../../../core/config/theme/app_typography.dart';
import 'home_artwork.dart';

class FreelancerPill extends StatelessWidget {
  const FreelancerPill({
    super.key,
    required this.name,
    required this.rating,
    required this.avatar,
  });

  final String name;
  final String rating;
  final String avatar;

  @override
  Widget build(BuildContext context) => Container(
    constraints: const BoxConstraints(minHeight: 44),
    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 5),
    decoration: BoxDecoration(
      color: AppColors.surface.withValues(alpha: 0.89),
      borderRadius: AppRadius.cardMD,
      boxShadow: AppShadows.card,
    ),
    child: Row(
      children: [
        SizedBox.square(
          dimension: 33,
          child: Stack(
            children: [
              Positioned.fill(child: ClipOval(child: HomeArtwork(avatar))),
              Positioned(
                right: 0,
                bottom: 0,
                child: Container(
                  width: 9,
                  height: 9,
                  decoration: BoxDecoration(
                    color: AppColors.verified,
                    shape: BoxShape.circle,
                    border: Border.all(color: AppColors.surface),
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(width: 6),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                name,
                style: AppTypography.labelSM.copyWith(
                  color: AppColors.textPrimary,
                  fontWeight: FontWeight.w600,
                ),
              ),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(
                    Icons.star_rounded,
                    size: 12,
                    color: AppColors.warning,
                  ),
                  const SizedBox(width: 2),
                  Flexible(child: Text(rating, style: AppTypography.labelSM)),
                ],
              ),
            ],
          ),
        ),
      ],
    ),
  );
}
