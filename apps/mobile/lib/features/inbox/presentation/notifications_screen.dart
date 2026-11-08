import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../data/inbox_preview.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key, required this.inbox});

  final InboxPreview inbox;

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  bool _unreadOnly = false;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          leading: IconButton(
            tooltip: 'Quay lại',
            onPressed: () =>
                context.canPop() ? context.pop() : context.go(RouteNames.home),
            icon: const Icon(Icons.arrow_back_rounded),
          ),
          title: const Text('Thông báo'),
        ),
        body: SafeArea(
          top: false,
          child: ListenableBuilder(
            listenable: widget.inbox,
            builder: (context, _) {
              final unread = widget.inbox.unreadNotifications;
              final notifications = widget.inbox.notifications
                  .where((item) => !_unreadOnly || !widget.inbox.isRead(item))
                  .toList();

              return ListView(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.screenH,
                  AppSpacing.md,
                  AppSpacing.screenH,
                  AppSpacing.xl,
                ),
                children: [
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: AppSpacing.sm,
                    children: [
                      Text('$unread thông báo chưa đọc',
                          style: AppTypography.bodyMD),
                      TextButton(
                        onPressed: unread == 0
                            ? null
                            : widget.inbox.markAllNotificationsRead,
                        child: const Text('Đọc tất cả'),
                      ),
                    ],
                  ),
                  Wrap(
                    spacing: AppSpacing.sm,
                    children: [
                      ChoiceChip(
                        label: const Text('Tất cả'),
                        selected: !_unreadOnly,
                        onSelected: (_) => setState(() => _unreadOnly = false),
                      ),
                      ChoiceChip(
                        label: const Text('Chưa đọc'),
                        selected: _unreadOnly,
                        onSelected: (_) => setState(() => _unreadOnly = true),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  if (notifications.isEmpty)
                    Padding(
                      padding:
                          const EdgeInsets.symmetric(vertical: AppSpacing.x3l),
                      child: Text(
                        _unreadOnly
                            ? 'Bạn đã đọc tất cả thông báo.'
                            : 'Chưa có thông báo.',
                        style: AppTypography.bodyMD,
                        textAlign: TextAlign.center,
                      ),
                    ),
                  for (final item in notifications)
                    Padding(
                      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                      child: _NotificationTile(
                        item: item,
                        isRead: widget.inbox.isRead(item),
                        onTap: () {
                          widget.inbox.markNotificationRead(item);
                          final conversationId = item.conversationId;
                          if (conversationId != null) {
                            context.push(
                                RouteNames.chatThreadPath(conversationId));
                          }
                        },
                      ),
                    ),
                ],
              );
            },
          ),
        ),
      );
}

class _NotificationTile extends StatelessWidget {
  const _NotificationTile({
    required this.item,
    required this.isRead,
    required this.onTap,
  });

  final PreviewNotification item;
  final bool isRead;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final isMessage = item.conversationId != null;
    return Semantics(
      value: isRead ? 'Đã đọc' : 'Chưa đọc',
      child: Material(
        color: isRead
            ? AppColors.surfaceSecondary
            : AppColors.primary.withValues(alpha: 0.05),
        borderRadius: AppRadius.cardMD,
        clipBehavior: Clip.antiAlias,
        child: ListTile(
          onTap: isMessage || !isRead ? onTap : null,
          leading: CircleAvatar(
            backgroundColor: AppColors.primary.withValues(alpha: 0.10),
            foregroundColor: AppColors.primary,
            child: Icon(isMessage
                ? Icons.chat_bubble_outline_rounded
                : Icons.notifications_none_rounded),
          ),
          title: Text(item.title, style: AppTypography.headingSM),
          subtitle: Padding(
            padding: const EdgeInsets.only(top: AppSpacing.xs),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(item.detail, style: AppTypography.bodySM),
                const SizedBox(height: AppSpacing.xs),
                Text(item.time, style: AppTypography.labelSM),
              ],
            ),
          ),
          trailing:
              isRead ? null : const Badge(backgroundColor: AppColors.primary),
        ),
      ),
    );
  }
}
