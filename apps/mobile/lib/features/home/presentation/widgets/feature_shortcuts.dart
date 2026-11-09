import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_shadows.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/router/route_names.dart';

class FeatureShortcuts extends StatelessWidget {
  const FeatureShortcuts({super.key, required this.onTap});

  final ValueChanged<String> onTap;

  static const _items = [
    (Icons.psychology_outlined, 'AI Matching', RouteNames.jobMatching),
    (Icons.lock_outline_rounded, 'Smart Contract', RouteNames.orders),
    (Icons.layers_outlined, 'NFT Ownership', RouteNames.nftOwnership),
    (Icons.balance_rounded, 'Dispute Resolution', RouteNames.orders),
  ];

  @override
  Widget build(BuildContext context) {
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
                Container(
                  width: width,
                  decoration: BoxDecoration(
                    borderRadius: AppRadius.cardSM,
                    boxShadow: AppShadows.card,
                  ),
                  child: Material(
                    color: Colors.white.withValues(alpha: 0.74),
                    shape: RoundedRectangleBorder(
                      borderRadius: AppRadius.cardSM,
                      side: BorderSide(
                          color: AppColors.primary.withValues(alpha: 0.29)),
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
                              Icon(icon, size: 27, color: AppColors.primary),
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
