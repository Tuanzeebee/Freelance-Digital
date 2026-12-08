import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/config/theme/ref_tokens.dart';
import '../../../../shared/widgets/prova_logo.dart';
import '../../../../shared/widgets/store_purchase_notice.dart';
import 'home_icons.dart';
import 'home_tour.dart';
import '../../../../core/config/app_prefs.dart';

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
    this.plain = false,
    this.inlineSearch,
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
  final bool plain;
  final Widget? inlineSearch;

  @override
  Widget build(BuildContext context) {
    if (onSearch != null) {
      final logo = Align(
        key: const ValueKey('header-logo'),
        alignment: Alignment.centerLeft,
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: ProvaWordmark(
            markSize: 35,
            textStyle: AppTypography.headingLG,
            proColor: plain ? AppColors.textPrimary : Colors.white,
            vaColor: plain ? AppColors.textPrimary : Colors.white,
          ),
        ),
      );
      return BackdropGroup(
        child: Padding(
          padding: const EdgeInsets.only(left: 9),
          child: Row(
            children: [
              Expanded(
                child: plain
                    ? AnimatedSwitcher(
                        duration: MediaQuery.disableAnimationsOf(context)
                            ? Duration.zero
                            : const Duration(milliseconds: 180),
                        transitionBuilder: (child, animation) => FadeTransition(
                          opacity: animation,
                          child: SlideTransition(
                            position: Tween<Offset>(
                              begin: const Offset(0, 0.12),
                              end: Offset.zero,
                            ).animate(animation),
                            child: child,
                          ),
                        ),
                        child: inlineSearch != null
                            ? KeyedSubtree(
                                key: const ValueKey('header-inline-search'),
                                child: inlineSearch!,
                              )
                            : logo,
                      )
                    : logo,
              ),
              Padding(
                padding: const EdgeInsets.all(AppSpacing.sm),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  spacing: plain ? AppSpacing.xs : AppSpacing.sm,
                  children: [
                    if (inlineSearch == null)
                      _HomeHeaderAction(
                        key: tourTargets ? HomeTour.search : null,
                        icon: HomeIcons.search,
                        label: tr('Tìm kiếm', 'Search'),
                        onTap: onSearch,
                        plain: plain,
                      ),
                    _HomeHeaderAction(
                      key: tourTargets ? HomeTour.orders : null,
                      icon: storeBuildOf(context)
                          ? HomeIcons.receipt
                          : HomeIcons.shoppingCart,
                      label: tr('Đơn hàng của tôi', 'My orders'),
                      onTap: onOpenOrders,
                      plain: plain,
                    ),
                    _HomeHeaderAction(
                      key: tourTargets ? HomeTour.bell : null,
                      icon: HomeIcons.bell,
                      label: tr('Thông báo', 'Notifications'),
                      hasUnread: hasUnreadNotifications,
                      onTap: onOpenNotifications,
                      plain: plain,
                    ),
                    _HomeHeaderAction(
                      key: tourTargets ? HomeTour.menu : null,
                      icon: HomeIcons.menu,
                      label: tr('Menu Trang chủ', 'Home menu'),
                      onTap: onOpenMenu,
                      plain: plain,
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
      decoration: BoxDecoration(
        color: AppColors.tone(const Color(0xFFECEFF6), const Color(0xFF1E293B)),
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
                      message: tr('Quay lại', 'Back'),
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
              tooltip: tr('Tài khoản', 'Account'),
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
    this.plain = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  final bool? hasUnread;
  final bool plain;

  static const _tileSize = 44.0;
  static final _blur = ui.ImageFilter.blur(sigmaX: 12, sigmaY: 12);
  static final _buttonStyle = IconButton.styleFrom(
    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
  );

  @override
  Widget build(BuildContext context) => Semantics(
    label: switch (hasUnread) {
      true => tr('Có thông báo chưa đọc', 'You have unread notifications'),
      false => tr('Không có thông báo chưa đọc', 'No unread notifications'),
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
      icon: plain
          ? SizedBox.square(
              dimension: _tileSize,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  Icon(icon, color: AppColors.textPrimary, size: 24),
                  if (hasUnread == true)
                    const Positioned(
                      top: 7,
                      right: 7,
                      child: Badge(
                        smallSize: 7,
                        backgroundColor: AppColors.error,
                      ),
                    ),
                ],
              ),
            )
          : ClipRRect(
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
