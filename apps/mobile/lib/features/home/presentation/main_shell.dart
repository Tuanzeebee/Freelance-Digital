import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/utils/responsive.dart';
import '../../inbox/data/inbox_preview.dart';
import 'widgets/bottom_nav_bar.dart';
import 'widgets/home_tour.dart';
import 'widgets/prova_side_right_menu.dart';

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
      endDrawer: branch == 0 ? const ProvaSideRightMenu() : null,
      endDrawerEnableOpenDragGesture: false,
      drawerScrimColor: AppColors.gradientDarkStart.withValues(alpha: 0.68),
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
