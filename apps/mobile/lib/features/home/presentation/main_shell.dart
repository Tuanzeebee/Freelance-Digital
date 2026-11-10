import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/responsive.dart';
import '../../../shared/widgets/app_text.dart';
import '../../inbox/data/inbox_preview.dart';
import 'widgets/bottom_nav_bar.dart';
import 'widgets/home_icons.dart';
import 'widgets/home_tour.dart';

/// Bottom-nav frame for the five tab roots.
class MainShell extends StatelessWidget {
  const MainShell({super.key, required this.shell, required this.inbox});

  final StatefulNavigationShell shell;
  final InboxPreview inbox;

  @override
  Widget build(BuildContext context) {
    final branch = shell.currentIndex;
    final showMessageBadge =
        branch == 0 || branch == HomeBottomNav.messagesIndex;
    return Scaffold(
      endDrawer: branch == 0 ? const _HomeMenuDrawer() : null,
      endDrawerEnableOpenDragGesture: false,
      drawerScrimColor: AppColors.overlay,
      body: shell,
      bottomNavigationBar: ListenableBuilder(
        listenable: inbox,
        builder: (context, _) => HomeBottomNav(
          key: HomeTour.nav,
          scale: context.responsive.scaleFor(354),
          currentIndex: branch,
          homeStyle: showMessageBadge,
          unreadMessages: showMessageBadge ? inbox.unreadMessages : 0,
          onTap: (target) {
            // Re-tapping the active tab returns it to its root.
            shell.goBranch(target, initialLocation: target == branch);
          },
        ),
      ),
    );
  }
}

class _HomeMenuDrawer extends StatelessWidget {
  const _HomeMenuDrawer();

  static const _items = [
    (HomeIcons.store, 'Marketplace', RouteNames.marketplace),
    (HomeIcons.briefcase, 'Đăng job mới', RouteNames.jobCreate),
    (HomeIcons.receipt, 'Đơn hàng của tôi', RouteNames.orders),
    (HomeIcons.chart, 'Portfolio on-chain', RouteNames.portfolio),
  ];

  @override
  Widget build(BuildContext context) {
    final close = Scaffold.of(context).closeEndDrawer;
    return Drawer(
      semanticLabel: 'Menu Trang chủ',
      width: math.min(360, MediaQuery.sizeOf(context).width * 0.85),
      backgroundColor: AppColors.surface,
      child: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(AppSpacing.md),
          children: [
            Padding(
              padding: const EdgeInsets.only(left: AppSpacing.lg),
              child: Row(
                children: [
                  const Expanded(child: AppText.headingMD('Menu')),
                  IconButton(
                    tooltip: 'Đóng menu',
                    onPressed: close,
                    icon: const Icon(Icons.close_rounded),
                  ),
                ],
              ),
            ),
            const Divider(color: AppColors.border),
            for (final (icon, title, route) in _items)
              ListTile(
                leading: Icon(icon, color: AppColors.primary),
                title: Text(title),
                onTap: () {
                  close();
                  context.push(route);
                },
              ),
            ListTile(
              leading: const Icon(Icons.help_outline_rounded,
                  color: AppColors.primary),
              title: const Text('Hướng dẫn sử dụng'),
              onTap: () {
                close();
                HomeTour.start(context);
              },
            ),
          ],
        ),
      ),
    );
  }
}
