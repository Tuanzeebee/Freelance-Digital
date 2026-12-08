import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/utils/responsive.dart';
import '../../../../shared/widgets/app_text.dart';
import 'home_artwork.dart';
import 'home_icons.dart';
import '../../../../shared/widgets/store_purchase_notice.dart';
import '../../../../core/config/app_prefs.dart';

class ProjectCard extends StatelessWidget {
  const ProjectCard({
    super.key,
    required this.title,
    required this.priceLabel,
    required this.thumbnail,
    required this.onChain,
    required this.onTap,
    this.artwork,
  });

  final String title;
  final String priceLabel;
  final String thumbnail;

  /// A real listing's image; [thumbnail] names the sample artwork otherwise.
  final Widget? artwork;
  final bool onChain;
  final VoidCallback onTap;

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
                    child: artwork ?? HomeArtwork(thumbnail),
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
                      if (onChain) ...[
                        const SizedBox(height: AppSpacing.sm),
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(
                              HomeIcons.circleCheck,
                              size: 14,
                              color: AppColors.verified,
                            ),
                            const SizedBox(width: AppSpacing.xs),
                            AppText.bodySM(
                              storeBuildOf(context)
                                  ? tr('Đã đăng ký', 'Registered')
                                  : 'On-chain',
                              color: AppColors.textPrimary,
                              weight: FontWeight.w500,
                            ),
                          ],
                        ),
                      ],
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
