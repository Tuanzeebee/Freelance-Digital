import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/router/route_names.dart';
import 'home_icons.dart';

class FeatureShortcuts extends StatelessWidget {
  const FeatureShortcuts({super.key, required this.onTap});

  final ValueChanged<String> onTap;

  static const _items = [
    (HomeIcons.brainCircuit, 'AI Matching', RouteNames.jobMatching),
    (HomeIcons.shieldCheck, 'Smart Contract', RouteNames.orders),
    (HomeIcons.layers, 'NFT Ownership', RouteNames.nftOwnership),
    (HomeIcons.scale, 'Dispute Resolution', RouteNames.orders),
  ];

  @override
  Widget build(BuildContext context) {
    final tileColor = Color.alphaBlend(
        AppColors.primary.withValues(alpha: 0.06), AppColors.surface);
    final tileBorder =
        BorderSide(color: AppColors.primary.withValues(alpha: 0.24));
    return LayoutBuilder(builder: (context, constraints) {
      const gap = 6.0;
      final textScale = MediaQuery.textScalerOf(context).scale(1);
      final minimumWidth = 70.0 * textScale.clamp(1.0, 3.0);
      final availableWidth =
          (constraints.maxWidth - (_items.length - 1) * gap) / _items.length;
      final width =
          availableWidth < minimumWidth ? minimumWidth : availableWidth;
      return SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Padding(
          padding: const EdgeInsets.only(bottom: 4),
          child: IntrinsicHeight(
            child:
                Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              for (final (index, (icon, label, route)) in _items.indexed) ...[
                if (index > 0) const SizedBox(width: gap),
                SizedBox(
                  width: width,
                  child: Material(
                    color: tileColor,
                    shape: RoundedRectangleBorder(
                      borderRadius: AppRadius.cardSM,
                      side: tileBorder,
                    ),
                    child: InkWell(
                      borderRadius: AppRadius.cardSM,
                      onTap: () => onTap(route),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 77),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 2, vertical: 7),
                          child: Column(
                            children: [
                              Icon(icon, size: 24, color: AppColors.primary),
                              const SizedBox(height: 5),
                              Text(
                                label,
                                textAlign: TextAlign.center,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: AppTypography.labelSM
                                    .copyWith(color: AppColors.textPrimary),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ]),
          ),
        ),
      );
    });
  }
}
