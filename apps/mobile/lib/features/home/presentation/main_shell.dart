import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import 'widgets/bottom_nav_bar.dart';

/// Bottom-nav frame for the five tab roots.
class MainShell extends StatelessWidget {
  const MainShell({super.key, required this.shell});

  final StatefulNavigationShell shell;

  @override
  Widget build(BuildContext context) {
    final branch = shell.currentIndex;
    return Scaffold(
      body: shell,
      bottomNavigationBar: HomeBottomNav(
        scale: MediaQuery.sizeOf(context).width / 354,
        currentIndex: branch,
        onTap: (target) {
          // Re-tapping the active tab returns it to its root.
          shell.goBranch(target, initialLocation: target == branch);
        },
      ),
    );
  }
}
