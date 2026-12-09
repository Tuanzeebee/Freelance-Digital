import 'package:flutter/material.dart';

import '../../core/config/theme/app_colors.dart';
import '../../core/config/theme/app_radius.dart';
import '../../core/config/theme/app_typography.dart';
import '../../core/config/app_prefs.dart';

/// Pill badge "Đã xác minh" with a check icon. Used next to verified
/// freelancers/owners.
class VerifiedBadge extends StatelessWidget {
  const VerifiedBadge({super.key, this.label});

  final String? label; // null: Đã xác minh / Verified

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: AppColors.verifiedBg,
        borderRadius: AppRadius.badge,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          const Icon(Icons.verified, size: 12, color: AppColors.verified),
          const SizedBox(width: 4),
          Text(
            label ?? tr('Đã xác minh', 'Verified'),
            style: AppTypography.labelSM.copyWith(color: AppColors.verified),
          ),
        ],
      ),
    );
  }
}
