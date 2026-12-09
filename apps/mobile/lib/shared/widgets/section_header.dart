import 'package:flutter/material.dart';

import '../../core/config/theme/app_colors.dart';
import '../../core/config/theme/app_typography.dart';
import '../../core/config/app_prefs.dart';

/// Row used at the top of each scrollable section:
/// `[ headingMD title ............... Xem tất cả > ]`
class SectionHeader extends StatelessWidget {
  const SectionHeader({
    super.key,
    required this.title,
    this.actionLabel,
    this.onActionTap,
    this.showAction = true,
  });

  final String title;
  final String? actionLabel; // null: Xem tất cả / See all
  final VoidCallback? onActionTap;
  final bool showAction;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: <Widget>[
        Expanded(child: Text(title, style: AppTypography.headingMD)),
        if (showAction)
          GestureDetector(
            onTap: onActionTap,
            behavior: HitTestBehavior.opaque,
            child: Row(
              children: <Widget>[
                Text(
                  actionLabel ?? tr('Xem tất cả', 'See all'),
                  style: AppTypography.labelMD.copyWith(
                    color: AppColors.primary,
                  ),
                ),
                const SizedBox(width: 2),
                const Icon(
                  Icons.chevron_right,
                  size: 16,
                  color: AppColors.primary,
                ),
              ],
            ),
          ),
      ],
    );
  }
}

/// Circular avatar with a status dot (green = online/verified, orange = busy).
class StatusAvatar extends StatelessWidget {
  const StatusAvatar({
    super.key,
    required this.initials,
    this.size = 40,
    this.backgroundColor,
    this.statusColor,
  });

  final String initials;
  final double size;
  final Color? backgroundColor;
  final Color? statusColor;

  @override
  Widget build(BuildContext context) {
    final Color bg =
        backgroundColor ?? AppColors.primary.withValues(alpha: 0.15);
    return SizedBox(
      width: size,
      height: size,
      child: Stack(
        clipBehavior: Clip.none,
        children: <Widget>[
          Container(
            width: size,
            height: size,
            decoration: BoxDecoration(color: bg, shape: BoxShape.circle),
            alignment: Alignment.center,
            child: Text(
              initials,
              style: AppTypography.labelLG.copyWith(
                color: AppColors.primary,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
          if (statusColor != null)
            Positioned(
              right: 0,
              bottom: 0,
              child: Container(
                width: size * 0.28,
                height: size * 0.28,
                decoration: BoxDecoration(
                  color: statusColor,
                  shape: BoxShape.circle,
                  border: Border.all(color: AppColors.surface, width: 2),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
