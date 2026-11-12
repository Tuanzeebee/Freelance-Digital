import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/config/theme/ref_tokens.dart';
import '../../../../shared/widgets/prova_logo.dart';
import 'home_icons.dart';
import 'home_tour.dart';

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
    this.tourTargets = true,
  });

  final double scale;
  final bool hasUnreadNotifications;
  final VoidCallback onOpenNotifications;
  final VoidCallback? onBack;
  final VoidCallback? onOpenProfile;
  final VoidCallback? onSearch;
  final VoidCallback? onOpenOrders;
  final VoidCallback? onOpenMenu;
  final bool tourTargets;

  @override
  Widget build(BuildContext context) {
    if (onSearch != null) {
      return BackdropGroup(
        child: Padding(
          padding: const EdgeInsets.only(left: 9),
          child: Row(
            children: [
              const Expanded(
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: ProvaWordmark(
                      markSize: 35,
                      textStyle: AppTypography.headingLG,
                      proColor: Colors.white,
                      vaColor: Colors.white,
                    ),
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.all(AppSpacing.sm),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  spacing: AppSpacing.sm,
                  children: [
                    _HomeHeaderAction(
                      key: tourTargets ? HomeTour.search : null,
                      icon: HomeIcons.search,
                      label: 'Tìm kiếm',
                      onTap: onSearch,
                    ),
                    _HomeHeaderAction(
                      key: tourTargets ? HomeTour.orders : null,
                      icon: HomeIcons.shoppingCart,
                      label: 'Đơn hàng của tôi',
                      onTap: onOpenOrders,
                    ),
                    _HomeHeaderAction(
                      key: tourTargets ? HomeTour.bell : null,
                      icon: HomeIcons.bell,
                      label: 'Thông báo',
                      hasUnread: hasUnreadNotifications,
                      onTap: onOpenNotifications,
                    ),
                    _HomeHeaderAction(
                      key: tourTargets ? HomeTour.menu : null,
                      icon: HomeIcons.menu,
                      label: 'Menu Trang chủ',
                      onTap: onOpenMenu,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      );
    }
    final wordmark = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        ProvaLogoMark(size: 36 * scale),
        SizedBox(width: 5 * scale),
        Flexible(
          child: Text(
            'Prova',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.sized(
              26,
              base: AppTypography.displayLarge,
            ).copyWith(color: RefTokens.ink),
          ),
        ),
      ],
    );
    final avatar = Container(
      width: 36 * scale,
      height: 36 * scale,
      decoration: const BoxDecoration(
        color: Color(0xFFECEFF6),
        shape: BoxShape.circle,
      ),
      child: Icon(
        Icons.person_rounded,
        color: const Color(0xFF94A1B9),
        size: 32 * scale,
      ),
    );
    return SizedBox(
      height: math.max(
        48.0,
        38 * scale * MediaQuery.textScalerOf(context).scale(1).clamp(1, 3),
      ),
      child: Row(
        children: <Widget>[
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
        ],
      ),
    );
  }
}

class _HomeHeaderAction extends StatelessWidget {
  const _HomeHeaderAction({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
    this.hasUnread,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  final bool? hasUnread;

  static const _tileSize = 44.0;
  static final _blur = ui.ImageFilter.blur(sigmaX: 12, sigmaY: 12);
  static final _buttonStyle = IconButton.styleFrom(
    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
  );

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
      constraints: const BoxConstraints.tightFor(
        width: _tileSize,
        height: _tileSize,
      ),
      padding: EdgeInsets.zero,
      alignment: Alignment.center,
      style: _buttonStyle,
      icon: ClipRRect(
        borderRadius: AppRadius.cardSM,
        child: BackdropFilter.grouped(
          filter: _blur,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: AppColors.textOnDark.withValues(alpha: 0.12),
              borderRadius: AppRadius.cardSM,
              border: Border.all(
                color: AppColors.textOnDark.withValues(alpha: 0.32),
              ),
            ),
            child: SizedBox.square(
              dimension: _tileSize,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  Icon(icon, color: AppColors.textOnDark, size: 22),
                  if (hasUnread == true)
                    const Positioned(
                      top: 6,
                      right: 6,
                      child: Badge(
                        smallSize: 7,
                        backgroundColor: AppColors.error,
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
