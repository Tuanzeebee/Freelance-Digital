import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_shadows.dart';
import '../../../../core/config/theme/app_typography.dart';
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
  Widget build(BuildContext context) {
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    final metadata = <Widget>[
      Row(mainAxisSize: MainAxisSize.min, children: [
        const Icon(Icons.star_rounded, size: 12, color: AppColors.warning),
        const SizedBox(width: 2),
        Flexible(child: Text(ratingLabel, style: AppTypography.labelSM)),
      ]),
      if (onChain)
        DecoratedBox(
          decoration: BoxDecoration(
            color: AppColors.surfaceSecondary,
            borderRadius: AppRadius.badge,
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 3, vertical: 2),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              const Icon(HomeIcons.circleCheck,
                  size: 11, color: AppColors.verified),
              const SizedBox(width: 2),
              Flexible(
                child: Text('On-chain',
                    style: AppTypography.labelSM
                        .copyWith(color: AppColors.textPrimary)),
              ),
            ]),
          ),
        ),
    ];
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: AppRadius.cardSM,
        boxShadow: AppShadows.card,
      ),
      child: Material(
        color: Colors.white.withValues(alpha: 0.91),
        borderRadius: AppRadius.cardSM,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(3),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                AspectRatio(
                  aspectRatio: 1.85,
                  child: ClipRRect(
                    borderRadius: AppRadius.cardSM,
                    child: Stack(children: [
                      Positioned.fill(child: HomeArtwork(thumbnail)),
                      Positioned(
                        top: 0,
                        right: 0,
                        child: IconButton(
                          onPressed: onFavouriteTap,
                          tooltip: favourite ? 'Bỏ yêu thích' : 'Yêu thích',
                          icon: DecoratedBox(
                            decoration: const BoxDecoration(
                              color: Colors.white,
                              shape: BoxShape.circle,
                            ),
                            child: SizedBox.square(
                              dimension: 23,
                              child: Icon(
                                favourite
                                    ? Icons.favorite_rounded
                                    : HomeIcons.heart,
                                color: favourite
                                    ? AppColors.error
                                    : AppColors.textSecondary,
                                size: 15,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ]),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(4, 4, 3, 4),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      ConstrainedBox(
                        constraints: BoxConstraints(minHeight: 27 * textScale),
                        child: Text(
                          title,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: AppTypography.labelSM.copyWith(
                              color: AppColors.textPrimary,
                              fontWeight: FontWeight.w700,
                              height: 1.18),
                        ),
                      ),
                      Text(priceLabel,
                          style:
                              AppTypography.priceSmall.copyWith(height: 1.2)),
                      const SizedBox(height: 3),
                      Wrap(
                        spacing: 4,
                        runSpacing: 2,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: metadata,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
