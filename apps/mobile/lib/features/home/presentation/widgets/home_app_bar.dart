import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_shadows.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/config/theme/ref_tokens.dart';
import '../../../../shared/widgets/prova_logo.dart';

class HomeAppBar extends StatelessWidget {
  const HomeAppBar({
    super.key,
    this.scale = 1,
    required this.hasUnreadNotifications,
    required this.onOpenNotifications,
    this.onBack,
    this.onOpenProfile,
    this.onSearch,
    this.onOpenOrders,
    this.onOpenMenu,
  });

  final double scale;
  final bool hasUnreadNotifications;
  final VoidCallback onOpenNotifications;
  final VoidCallback? onBack;
  final VoidCallback? onOpenProfile;
  final VoidCallback? onSearch;
  final VoidCallback? onOpenOrders;
  final VoidCallback? onOpenMenu;

  @override
  Widget build(BuildContext context) {
    if (onSearch != null) {
      return Padding(
        padding: const EdgeInsets.fromLTRB(9, 3, 3, 0),
        child: Row(children: [
          const Expanded(
            child: Align(
              alignment: Alignment.centerLeft,
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: ProvaWordmark(
                  markSize: 35,
                  textStyle: AppTypography.headingLG,
                  vaColor: AppColors.textPrimary,
                ),
              ),
            ),
          ),
          _HomeHeaderAction(
            icon: Icons.search_rounded,
            label: 'Tìm kiếm',
            onTap: onSearch,
          ),
          _HomeHeaderAction(
            icon: Icons.shopping_cart_outlined,
            label: 'Đơn hàng của tôi',
            onTap: onOpenOrders,
          ),
          _HomeHeaderAction(
            icon: Icons.notifications_none_rounded,
            label: 'Thông báo',
            hasUnread: hasUnreadNotifications,
            onTap: onOpenNotifications,
          ),
          _HomeHeaderAction(
            icon: Icons.menu_rounded,
            label: 'Menu Trang chủ',
            onTap: onOpenMenu,
          ),
        ]),
      );
    }
    final wordmark = Row(mainAxisSize: MainAxisSize.min, children: [
      ProvaLogoMark(size: 36 * scale),
      SizedBox(width: 5 * scale),
      Flexible(
        child: Text('Prova',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.sized(26, base: AppTypography.displayLarge)
                .copyWith(color: RefTokens.ink)),
      ),
    ]);
    final avatar = Container(
      width: 36 * scale,
      height: 36 * scale,
      decoration:
          const BoxDecoration(color: Color(0xFFECEFF6), shape: BoxShape.circle),
      child: Icon(Icons.person_rounded,
          color: const Color(0xFF94A1B9), size: 32 * scale),
    );
    return SizedBox(
      height: math.max(
        48.0,
        38 * scale * MediaQuery.textScalerOf(context).scale(1).clamp(1, 3),
      ),
      child: Row(children: <Widget>[
        Expanded(
          child: Align(
            alignment: Alignment.centerLeft,
            child: onBack == null
                ? wordmark
                : Tooltip(
                    message: 'Quay lại',
                    child: InkWell(
                      borderRadius: BorderRadius.circular(12),
                      onTap: onBack,
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 44),
                        child: wordmark,
                      ),
                    ),
                  ),
          ),
        ),
        NotificationBell(
          hasUnread: hasUnreadNotifications,
          onTap: onOpenNotifications,
        ),
        const SizedBox(width: AppSpacing.sm),
        if (onOpenProfile == null)
          avatar
        else
          IconButton(
            onPressed: onOpenProfile,
            tooltip: 'Tài khoản',
            padding: EdgeInsets.zero,
            icon: avatar,
          ),
      ]),
    );
  }
}

class _HomeHeaderAction extends StatelessWidget {
  const _HomeHeaderAction({
    required this.icon,
    required this.label,
    required this.onTap,
    this.hasUnread,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  final bool? hasUnread;

  @override
  Widget build(BuildContext context) => Semantics(
        label: switch (hasUnread) {
          true => 'Có thông báo chưa đọc',
          false => 'Không có thông báo chưa đọc',
          null => null,
        },
        child: IconButton(
          tooltip: label,
          onPressed: onTap,
          constraints: const BoxConstraints.tightFor(width: 44, height: 44),
          padding: EdgeInsets.zero,
          icon: DecoratedBox(
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.9),
              shape: BoxShape.circle,
              boxShadow: AppShadows.card,
            ),
            child: SizedBox.square(
              dimension: 35,
              child: Center(
                child: Badge(
                  isLabelVisible: hasUnread ?? false,
                  smallSize: 8,
                  backgroundColor: AppColors.error,
                  child: Icon(icon, color: AppColors.textPrimary, size: 22),
                ),
              ),
            ),
          ),
        ),
      );
}
