import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../inbox/data/inbox_preview.dart';
import 'widgets/bottom_nav_bar.dart';

/// Bottom-nav frame for the five tab roots.
class MainShell extends StatelessWidget {
  const MainShell({super.key, required this.shell, required this.inbox});

  final StatefulNavigationShell shell;
  final InboxPreview inbox;

  @override
  Widget build(BuildContext context) {
    final branch = shell.currentIndex;
    return Scaffold(
      body: shell,
      bottomNavigationBar: ListenableBuilder(
        listenable: inbox,
        builder: (context, _) => HomeBottomNav(
          scale: MediaQuery.sizeOf(context).width / 354,
          currentIndex: branch,
          homeStyle: branch == 0,
          unreadMessages: branch == 0 ? inbox.unreadMessages : 0,
          onTap: (target) {
            // Re-tapping the active tab returns it to its root.
            shell.goBranch(target, initialLocation: target == branch);
          },
        ),
      ),
    );
  }
}
