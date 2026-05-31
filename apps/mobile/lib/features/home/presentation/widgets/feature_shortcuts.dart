import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/utils/design_scale.dart';

/// 5-item horizontal feature shortcut row used right under the hero card on
/// the home screen.
class FeatureShortcuts extends StatelessWidget {
  const FeatureShortcuts({super.key});

  static const List<_Feature> _items = <_Feature>[
    _Feature(icon: Icons.psychology_outlined, label: 'AI Matching'),
    _Feature(
      icon: Icons.lock_outline,
      label: 'Escrow\nSmart Contract',
    ),
    _Feature(icon: Icons.token_outlined, label: 'NFT\nOwnership'),
    _Feature(icon: Icons.balance_outlined, label: 'Dispute\nResolution'),
    _Feature(
      icon: Icons.bar_chart_rounded,
      label: 'Portfolio\non-chain',
    ),
  ];

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: _items
          .map(
            (_Feature f) => Expanded(child: _FeatureTile(feature: f)),
          )
          .toList(growable: false),
    );
  }
}

class _Feature {
  const _Feature({required this.icon, required this.label});

  final IconData icon;
  final String label;
}

class _FeatureTile extends StatelessWidget {
  const _FeatureTile({required this.feature});

  final _Feature feature;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: <Widget>[
        Container(
          width: 48,
          height: 48,
          decoration: BoxDecoration(
            color: AppColors.surfaceSecondary,
            borderRadius: BorderRadius.circular(AppRadius.lg),
            border: Border.all(
              color: AppColors.borderSoft,
            ),
          ),
          child: Icon(feature.icon, size: 22, color: AppColors.primary),
        ),
        SizedBox(height: context.sy(7)),
        SizedBox(
          height: 32,
          child: Text(
            feature.label,
            textAlign: TextAlign.center,
            maxLines: 2,
            style: AppTypography.bodySM.copyWith(
              color: AppColors.textPrimary,
              height: 1.25,
              fontSize: context.ss(10),
              fontWeight: FontWeight.w500,
            ),
          ),
        ),
      ],
    );
  }
}
