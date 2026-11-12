import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_shadows.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/router/route_names.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../../account_settings/presentation/widgets/prova_settings_widgets.dart';
import '../../../auth/data/auth_controller.dart';
import 'home_icons.dart';
import 'home_tour.dart';

class ProvaSideRightMenu extends StatelessWidget {
  const ProvaSideRightMenu({super.key, this.auth});
  final AuthController? auth;

  static const _workspace = [
    (HomeIcons.store, 'Marketplace', RouteNames.marketplace),
    (HomeIcons.briefcase, 'Đăng job mới', RouteNames.jobCreate),
    (HomeIcons.receipt, 'Đơn hàng của tôi', RouteNames.orders),
    (HomeIcons.chart, 'Portfolio on-chain', RouteNames.portfolio),
  ];
  static const _inset = AppSpacing.sectionGap;

  Future<void> _confirmLogout(BuildContext context) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Đăng xuất khỏi Prova?'),
        content: const Text('Bạn sẽ trở về màn hình đăng nhập.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Huỷ'),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Đăng xuất'),
          ),
        ],
      ),
    );
    if (context.mounted && confirmed == true) {
      if (auth?.api.configured == true) {
        try {
          await auth!.signOut();
        } on Object {
          if (context.mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text(
                  auth!.error ?? 'Không thể đăng xuất. Vui lòng thử lại.',
                ),
              ),
            );
          }
          return;
        }
      }
      if (!context.mounted) return;
      Scaffold.of(context).closeEndDrawer();
      context.go(RouteNames.login);
    }
  }

  @override
  Widget build(BuildContext context) {
    final close = Scaffold.of(context).closeEndDrawer;
    void open(String route) {
      close();
      context.push(route);
    }

    final sections = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _AccountHeader(
          onClose: close,
          onProfile: () {
            close();
            context.go(RouteNames.profile);
          },
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(_inset, 22, _inset, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const _SectionLabel('Không gian làm việc'),
              const SizedBox(height: 6),
              for (final (icon, title, route) in _workspace)
                ProvaSettingsRow(
                  icon: icon,
                  title: title,
                  minHeight: 56,
                  chevronColor: AppColors.textSecondary,
                  onTap: () => open(route),
                ),
              const Padding(
                padding: EdgeInsets.only(top: 14, bottom: 12),
                child: Divider(height: 1, color: AppColors.borderSoft),
              ),
              const _SectionLabel('Tài khoản'),
              const SizedBox(height: 6),
              ProvaSettingsRow(
                icon: HomeIcons.settings,
                title: 'Cài đặt',
                minHeight: 56,
                chevronColor: AppColors.textSecondary,
                onTap: () => open(RouteNames.settings),
              ),
              ProvaSettingsRow(
                icon: HomeIcons.globe,
                title: 'Ngôn ngữ',
                value: provaLanguage,
                minHeight: 56,
                chevronColor: AppColors.textSecondary,
                onTap: () => showProvaLanguage(context),
              ),
            ],
          ),
        ),
      ],
    );
    final footer = Padding(
      padding: const EdgeInsets.fromLTRB(_inset, 12, _inset, 9),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.end,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: () {
                final shellContext = Scaffold.of(context).context;
                close();
                context.go(RouteNames.home);
                WidgetsBinding.instance.addPostFrameCallback((_) {
                  if (shellContext.mounted) HomeTour.start(shellContext);
                });
              },
              style: TextButton.styleFrom(
                minimumSize: const Size(44, 44),
                padding: EdgeInsets.zero,
              ),
              child: const AppText.bodySM(
                'Hướng dẫn sử dụng',
                color: AppColors.textSecondary,
              ),
            ),
          ),
          const Divider(height: 10, color: AppColors.borderSoft),
          ProvaSettingsRow(
            icon: HomeIcons.logOut,
            title: 'Đăng xuất',
            minHeight: 56,
            muted: true,
            showChevron: false,
            onTap: () => _confirmLogout(context),
          ),
          const SizedBox(height: 12),
          const AppText(
            'PROVA  ·  DIGITAL ASSETS MARKETPLACE',
            style: AppTypography.labelSM,
            color: AppColors.textSecondary,
            align: TextAlign.center,
          ),
        ],
      ),
    );

    return Drawer(
      semanticLabel: 'Menu Trang chủ',
      width: math.min(360, MediaQuery.sizeOf(context).width * 0.85),
      backgroundColor: AppColors.surface,
      surfaceTintColor: Colors.transparent,
      shape: const RoundedRectangleBorder(),
      child: SafeArea(
        top: false,
        child: LayoutBuilder(
          builder: (_, constraints) => SingleChildScrollView(
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: constraints.maxHeight),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [sections, footer],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _AccountHeader extends StatelessWidget {
  const _AccountHeader({required this.onClose, required this.onProfile});

  final VoidCallback onClose;
  final VoidCallback onProfile;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      gradient: LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [
          Color.alphaBlend(
            AppColors.secondary.withValues(alpha: 0.04),
            AppColors.surface,
          ),
          Color.alphaBlend(
            AppColors.primary.withValues(alpha: 0.09),
            AppColors.surface,
          ),
        ],
      ),
    ),
    child: SafeArea(
      bottom: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 6, 20, 40),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Align(
              alignment: AlignmentDirectional.centerEnd,
              child: IconButton(
                tooltip: 'Đóng menu',
                onPressed: onClose,
                icon: const Icon(
                  HomeIcons.x,
                  color: provaSettingsInk,
                  size: 25,
                ),
              ),
            ),
            const SizedBox(height: 6),
            InkWell(
              onTap: onProfile,
              borderRadius: AppRadius.cardMD,
              child: const Row(
                children: [
                  _ProvaAvatar(),
                  SizedBox(width: 11),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        AppText.headingMD(
                          'Tài khoản Prova',
                          color: provaSettingsInk,
                          weight: FontWeight.w800,
                        ),
                        SizedBox(height: 3),
                        Row(
                          children: [
                            Flexible(
                              child: AppText.label(
                                'Xem hồ sơ của tôi',
                                color: AppColors.primary,
                              ),
                            ),
                            SizedBox(width: 4),
                            Icon(
                              HomeIcons.chevronRight,
                              color: AppColors.primary,
                              size: 16,
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

class _ProvaAvatar extends StatelessWidget {
  const _ProvaAvatar();

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: Stack(
      children: [
        DecoratedBox(
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            border: Border.all(color: AppColors.surface, width: 2),
            boxShadow: AppShadows.card,
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [
                Color.alphaBlend(
                  AppColors.brandCobaltVibrant.withValues(alpha: 0.2),
                  AppColors.surface,
                ),
                Color.alphaBlend(
                  AppColors.primary.withValues(alpha: 0.18),
                  AppColors.surface,
                ),
              ],
            ),
          ),
          child: const SizedBox.square(
            dimension: 56,
            child: Center(
              child: AppText.headingLG(
                'PV',
                color: AppColors.primary,
                weight: FontWeight.w800,
              ),
            ),
          ),
        ),
        PositionedDirectional(
          end: 2,
          bottom: 2,
          child: Container(
            width: 13,
            height: 13,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: AppColors.success,
              border: Border.all(color: AppColors.surface, width: 2.5),
            ),
          ),
        ),
      ],
    ),
  );
}

class _SectionLabel extends StatelessWidget {
  const _SectionLabel(this.label);

  final String label;

  @override
  Widget build(BuildContext context) => Semantics(
    header: true,
    child: Text(
      label.toUpperCase(),
      style: AppTypography.sized(11, base: AppTypography.labelSM).copyWith(
        color: AppColors.textSecondary,
        fontWeight: FontWeight.w800,
        letterSpacing: 1.15,
      ),
    ),
  );
}
