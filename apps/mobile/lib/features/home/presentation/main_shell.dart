import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/router/route_names.dart';
import 'widgets/bottom_nav_bar.dart';

/// Bottom-nav frame for the four tab roots (home, explore, inbox, account).
/// Slot 2 ("Đăng bán") is an action, not a tab, so nav slots 3–4 map to
/// branches 2–3.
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
        currentIndex: branch < 2 ? branch : branch + 1,
        onTap: (slot) {
          final target = slot < 2 ? slot : slot - 1;
          // Re-tapping the active tab returns it to its root.
          shell.goBranch(target, initialLocation: target == branch);
        },
        onFabTap: () => showPostingSheet(context),
      ),
    );
  }
}

Future<void> showPostingSheet(BuildContext context) =>
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (sheet) {
        Widget item(IconData icon, String title, String detail, String route) =>
            ListTile(
              leading: Icon(icon, color: const Color(0xFF0067FF)),
              title: Text(title),
              subtitle: Text(detail),
              onTap: () {
                Navigator.pop(sheet);
                context.push(route);
              },
            );
        return SafeArea(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            item(Icons.add_box_outlined, 'Đăng job mới',
                'Tuyển freelancer cho dự án của bạn', RouteNames.jobCreate),
            item(Icons.auto_awesome_rounded, 'AI gợi ý giá',
                'Ước tính ngân sách trước khi đăng', RouteNames.jobPricing),
            item(Icons.assignment_outlined, 'Job đã đăng',
                'Xem đề xuất và trạng thái job', RouteNames.jobManage),
            const SizedBox(height: 8),
          ]),
        );
      },
    );
