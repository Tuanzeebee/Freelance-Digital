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
import '../../../../core/config/app_prefs.dart';

class ProvaSideRightMenu extends StatelessWidget {
  const ProvaSideRightMenu({super.key, this.auth});
  final AuthController? auth;

  static List<(IconData, String, String)> get _workspace => [
    (HomeIcons.store, 'Marketplace', RouteNames.marketplace),
    (
      HomeIcons.briefcase,
      tr('Đăng job mới', 'Post a new job'),
      RouteNames.jobCreate,
    ),
    (HomeIcons.receipt, tr('Đơn hàng của tôi', 'My orders'), RouteNames.orders),
    (HomeIcons.chart, 'Portfolio on-chain', RouteNames.portfolio),
  ];
  static const _inset = AppSpacing.sectionGap;

  Future<void> _confirmLogout(BuildContext context) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(tr('Đăng xuất khỏi Prova?', 'Sign out of Prova?')),
        content: Text(
          tr(
            'Bạn sẽ trở về màn hình đăng nhập.',
            'You will go back to the sign-in screen.',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text(tr('Huỷ', 'Cancel')),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(tr('Đăng xuất', 'Sign out')),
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
                  auth!.error ??
                      tr(
                        'Không thể đăng xuất. Vui lòng thử lại.',
                        'Could not sign out. Please try again.',
                      ),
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
              _SectionLabel(tr('Không gian làm việc', 'Workspace')),
              const SizedBox(height: 6),
              for (final (icon, title, route) in _workspace)
                ProvaSettingsRow(
                  icon: icon,
                  title: title,
                  minHeight: 56,
                  chevronColor: AppColors.textSecondary,
                  onTap: () => open(route),
                ),
              Padding(
                padding: const EdgeInsets.only(top: 14, bottom: 12),
                child: Divider(height: 1, color: AppColors.borderSoft),
              ),
              _SectionLabel(tr('Tài khoản', 'Account')),
              const SizedBox(height: 6),
              ProvaSettingsRow(
                icon: HomeIcons.settings,
                title: tr('Cài đặt', 'Settings'),
                minHeight: 56,
                chevronColor: AppColors.textSecondary,
                onTap: () => open(RouteNames.settings),
              ),
              ProvaSettingsRow(
                icon: HomeIcons.globe,
                title: tr('Ngôn ngữ', 'Language'),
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
              child: AppText.bodySM(
                tr('Hướng dẫn sử dụng', 'User guide'),
                color: AppColors.textSecondary,
              ),
            ),
          ),
          Divider(height: 10, color: AppColors.borderSoft),
          ProvaSettingsRow(
            icon: HomeIcons.logOut,
            title: tr('Đăng xuất', 'Sign out'),
            minHeight: 56,
            muted: true,
            showChevron: false,
            onTap: () => _confirmLogout(context),
          ),
          const SizedBox(height: 12),
          AppText(
            'PROVA  ·  DIGITAL ASSETS MARKETPLACE',
            style: AppTypography.labelSM,
            color: AppColors.textSecondary,
            align: TextAlign.center,
          ),
        ],
      ),
    );

    return Drawer(
      semanticLabel: tr('Menu Trang chủ', 'Home menu'),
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
                tooltip: tr('Đóng menu', 'Close menu'),
                onPressed: onClose,
                icon: Icon(HomeIcons.x, color: provaSettingsInk, size: 25),
              ),
            ),
            const SizedBox(height: 6),
            InkWell(
              onTap: onProfile,
              borderRadius: AppRadius.cardMD,
              child: Row(
                children: [
                  const _ProvaAvatar(),
                  const SizedBox(width: 11),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        AppText.headingMD(
                          tr('Tài khoản Prova', 'Prova account'),
                          color: provaSettingsInk,
                          weight: FontWeight.w800,
                        ),
                        const SizedBox(height: 3),
                        Row(
                          children: [
                            Flexible(
                              child: AppText.label(
                                tr('Xem hồ sơ của tôi', 'View my profile'),
                                color: AppColors.primary,
                              ),
                            ),
                            const SizedBox(width: 4),
                            const Icon(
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
