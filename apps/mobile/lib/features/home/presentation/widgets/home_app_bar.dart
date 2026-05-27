import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../shared/widgets/fdasmart_logo.dart';

/// App bar for the home screen: hamburger + centered FDASmart word-mark +
/// notification bell with an unread dot.
class HomeAppBar extends StatelessWidget implements PreferredSizeWidget {
  const HomeAppBar({
    super.key,
    this.onMenuTap,
    this.onNotificationTap,
    this.hasUnread = true,
  });

  final VoidCallback? onMenuTap;
  final VoidCallback? onNotificationTap;
  final bool hasUnread;

  @override
  Size get preferredSize => const Size.fromHeight(kToolbarHeight);

  @override
  Widget build(BuildContext context) {
    return AppBar(
      backgroundColor: AppColors.surface,
      surfaceTintColor: AppColors.surface,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: true,
      titleSpacing: 0,
      leading: IconButton(
        onPressed: onMenuTap,
        icon: const Icon(
          Icons.menu_rounded,
          size: 24,
          color: AppColors.textPrimary,
        ),
      ),
      title: const FdaSmartWordmark(markSize: 22),
      actions: <Widget>[
        Padding(
          padding: const EdgeInsets.only(right: 12),
          child: NotificationBell(
            hasUnread: hasUnread,
            onTap: onNotificationTap,
          ),
        ),
      ],
    );
  }
}
