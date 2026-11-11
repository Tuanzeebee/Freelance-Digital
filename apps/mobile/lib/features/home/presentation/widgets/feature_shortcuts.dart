import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/router/route_names.dart';
import '../../../../core/utils/responsive.dart';
import '../../../../shared/widgets/app_text.dart';
import 'home_icons.dart';

class FeatureShortcuts extends StatelessWidget {
  const FeatureShortcuts({super.key, required this.onTap});

  final ValueChanged<String> onTap;

  static const _items = [
    (HomeIcons.brainCircuit, 'AI\nMatching', RouteNames.jobMatching),
    (HomeIcons.filePenLine, 'Smart Contract', RouteNames.orders),
    (HomeIcons.layers, 'NFT Ownership', RouteNames.nftOwnership),
    (HomeIcons.scale, 'Dispute Resolution', RouteNames.orders),
  ];

  @override
  Widget build(BuildContext context) {
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.xs,
        0,
        AppSpacing.xs,
        AppSpacing.xs,
      ),
      child: AdaptiveRow(
        gap: AppSpacing.sm,
        minItemWidth: 76.0 * textScale.clamp(1.0, 3.0),
        children: [
          for (final (icon, label, route) in _items)
            Material(
              color: AppColors.surface.withValues(alpha: 0.88),
              shape: RoundedRectangleBorder(
                borderRadius: AppRadius.cardSM,
                side: BorderSide(
                  color: AppColors.primary.withValues(alpha: 0.2),
                ),
              ),
              child: InkWell(
                borderRadius: AppRadius.cardSM,
                onTap: () => onTap(route),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 80),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.xs,
                      vertical: AppSpacing.sm,
                    ),
                    child: Column(
                      children: [
                        Icon(icon, size: 22, color: AppColors.primary),
                        const SizedBox(height: AppSpacing.xs),
                        AppText.bodySM(
                          label,
                          align: TextAlign.center,
                          color: AppColors.textPrimary,
                          weight: FontWeight.w600,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
