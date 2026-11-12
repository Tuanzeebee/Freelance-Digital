import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../auth/data/auth_controller.dart';
import '../../inbox/data/inbox_preview.dart';
import 'widgets/bottom_nav_bar.dart';
import 'widgets/home_tour.dart';
import 'widgets/prova_side_right_menu.dart';

/// Bottom-nav frame for the five tab roots.
class MainShell extends StatelessWidget {
  const MainShell({
    super.key,
    required this.shell,
    required this.inbox,
    this.auth,
  });

  final StatefulNavigationShell shell;
  final InboxPreview inbox;
  final AuthController? auth;

  @override
  Widget build(BuildContext context) {
    final branch = shell.currentIndex;
    return Scaffold(
      endDrawer: branch < 2 || branch == HomeBottomNav.moreIndex
          ? ProvaSideRightMenu(auth: auth)
          : null,
      endDrawerEnableOpenDragGesture: false,
      drawerScrimColor: AppColors.gradientDarkStart.withValues(alpha: 0.68),
      body: shell,
      bottomNavigationBar: ListenableBuilder(
        listenable: inbox,
        builder: (context, _) => HomeBottomNav(
          key: HomeTour.nav,
          currentIndex: branch,
          unreadMessages: inbox.unreadMessages,
          onTap: (target) {
            // Re-tapping the active tab returns it to its root.
            shell.goBranch(
              target,
              initialLocation:
                  target == branch || target == HomeBottomNav.moreIndex,
            );
          },
        ),
      ),
    );
  }
}
