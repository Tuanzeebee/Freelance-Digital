import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/utils/responsive.dart';
import '../../../../shared/widgets/app_text.dart';
import 'home_artwork.dart';
import 'home_icons.dart';

class ProjectCard extends StatelessWidget {
  const ProjectCard({
    super.key,
    required this.title,
    required this.priceLabel,
    required this.ratingLabel,
    required this.thumbnail,
    required this.onChain,
    required this.onTap,
    required this.onFavouriteTap,
    this.favourite = false,
  });

  final String title;
  final String priceLabel;
  final String ratingLabel;
  final String thumbnail;
  final bool onChain;
  final VoidCallback onTap;
  final VoidCallback onFavouriteTap;
  final bool favourite;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final compact =
          constraints.maxWidth < 360 ||
          MediaQuery.textScalerOf(context).scale(14) > 17.5;
      final titleText = AppText.body(
        title,
        color: AppColors.textPrimary,
        weight: FontWeight.w600,
      );
      final price = AppText.price(priceLabel);
      return Material(
        type: MaterialType.transparency,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: Row(
              children: [
                SizedBox(
                  width: context.responsive.s(80),
                  height: 72,
                  child: ClipRRect(
                    borderRadius: AppRadius.cardSM,
                    child: Stack(
                      children: [
                        Positioned.fill(child: HomeArtwork(thumbnail)),
                        Positioned(
                          top: 0,
                          right: 0,
                          child: IconButton(
                            onPressed: onFavouriteTap,
                            tooltip: favourite ? 'Bỏ yêu thích' : 'Yêu thích',
                            constraints: const BoxConstraints(
                              minWidth: 44,
                              minHeight: 44,
                            ),
                            padding: EdgeInsets.zero,
                            icon: DecoratedBox(
                              decoration: const BoxDecoration(
                                color: AppColors.surface,
                                shape: BoxShape.circle,
                              ),
                              child: Padding(
                                padding: const EdgeInsets.all(AppSpacing.xs),
                                child: Icon(
                                  favourite
                                      ? Icons.favorite_rounded
                                      : HomeIcons.heart,
                                  color: favourite
                                      ? AppColors.error
                                      : AppColors.textSecondary,
                                  size: 18,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (compact) ...[
                        titleText,
                        const SizedBox(height: AppSpacing.xs),
                        price,
                      ] else
                        Row(
                          children: [
                            Expanded(child: titleText),
                            const SizedBox(width: AppSpacing.md),
                            price,
                          ],
                        ),
                      const SizedBox(height: AppSpacing.sm),
                      Wrap(
                        spacing: AppSpacing.md,
                        runSpacing: AppSpacing.xs,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(
                                Icons.star_rounded,
                                size: 16,
                                color: AppColors.warning,
                              ),
                              const SizedBox(width: AppSpacing.xs),
                              AppText.bodySM(
                                ratingLabel,
                                weight: FontWeight.w500,
                              ),
                            ],
                          ),
                          if (onChain)
                            const Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  HomeIcons.circleCheck,
                                  size: 14,
                                  color: AppColors.verified,
                                ),
                                SizedBox(width: AppSpacing.xs),
                                AppText.bodySM(
                                  'On-chain',
                                  color: AppColors.textPrimary,
                                  weight: FontWeight.w500,
                                ),
                              ],
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    },
  );
}
