import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/router/route_names.dart';
import '../../auth/data/auth_controller.dart';
import '../../inbox/data/inbox_preview.dart';
import 'widgets/bottom_nav_bar.dart';
import 'widgets/home_tour.dart';
import 'widgets/prova_side_right_menu.dart';

/// Bottom-nav frame for the five tab roots.
class MainShell extends StatefulWidget {
  const MainShell({
    super.key,
    required this.shell,
    required this.inbox,
    required this.currentPath,
    this.auth,
  });

  final StatefulNavigationShell shell;
  final InboxPreview inbox;
  final AuthController? auth;
  final String currentPath;

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  bool _navigationHidden = false;

  @override
  void didUpdateWidget(covariant MainShell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.currentPath != oldWidget.currentPath) {
      _navigationHidden = false;
    }
  }

  bool _onScroll(UserScrollNotification notification) {
    if (widget.currentPath != RouteNames.more ||
        notification.depth != 0 ||
        notification.metrics.axis != Axis.vertical ||
        notification.metrics.maxScrollExtent <= 0 ||
        notification.direction == ScrollDirection.idle) {
      return false;
    }
    final hide = notification.direction == ScrollDirection.reverse;
    final navigationHeight = HomeTour.nav.currentContext?.size?.height ?? 0;
    // Keep navigation reachable if removing it would make the list unscrollable.
    if (hide && notification.metrics.maxScrollExtent <= navigationHeight) {
      return false;
    }
    if (_navigationHidden != hide) {
      setState(() => _navigationHidden = hide);
    }
    return false;
  }

  bool _onScrollMetrics(ScrollMetricsNotification notification) {
    if (_navigationHidden &&
        widget.currentPath == RouteNames.more &&
        notification.depth == 0 &&
        notification.metrics.axis == Axis.vertical &&
        notification.metrics.maxScrollExtent <= 0) {
      setState(() => _navigationHidden = false);
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final branch = widget.shell.currentIndex;
    final duration = MediaQuery.disableAnimationsOf(context)
        ? Duration.zero
        : const Duration(milliseconds: 200);
    return Scaffold(
      endDrawer: branch != HomeBottomNav.messagesIndex
          ? ProvaSideRightMenu(auth: widget.auth)
          : null,
      endDrawerEnableOpenDragGesture: false,
      drawerScrimColor: AppColors.gradientDarkStart.withValues(alpha: 0.68),
      body: NotificationListener<ScrollMetricsNotification>(
        onNotification: _onScrollMetrics,
        child: NotificationListener<UserScrollNotification>(
          onNotification: _onScroll,
          child: widget.shell,
        ),
      ),
      bottomNavigationBar: ClipRect(
        child: AnimatedAlign(
          key: const Key('shell-navigation-visibility'),
          alignment: Alignment.topCenter,
          heightFactor: _navigationHidden ? 0 : 1,
          duration: duration,
          curve: Curves.easeOutCubic,
          child: AnimatedSlide(
            offset: _navigationHidden ? const Offset(0, 1) : Offset.zero,
            duration: duration,
            curve: Curves.easeOutCubic,
            child: IgnorePointer(
              ignoring: _navigationHidden,
              child: ExcludeSemantics(
                excluding: _navigationHidden,
                child: ListenableBuilder(
                  listenable: widget.inbox,
                  builder: (context, _) => HomeBottomNav(
                    key: HomeTour.nav,
                    currentIndex: branch,
                    unreadMessages: widget.inbox.unreadMessages,
                    onTap: (target) {
                      // Re-tapping the active tab returns it to its root.
                      widget.shell.goBranch(
                        target,
                        initialLocation:
                            target == branch ||
                            target == HomeBottomNav.moreIndex,
                      );
                    },
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
