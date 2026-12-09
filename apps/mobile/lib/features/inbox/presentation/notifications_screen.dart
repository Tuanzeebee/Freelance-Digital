import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../data/inbox_preview.dart';
import 'widgets/inbox_ui.dart';
import '../../../core/config/app_prefs.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key, required this.inbox});

  final InboxPreview inbox;

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  bool _unreadOnly = false;

  @override
  void initState() {
    super.initState();
    widget.inbox.refresh();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: DecoratedBox(
      decoration: BoxDecoration(gradient: InboxUi.background),
      child: SafeArea(
        child: ListenableBuilder(
          listenable: widget.inbox,
          builder: (context, _) {
            final unread = widget.inbox.unreadNotifications;
            final notifications = widget.inbox.notifications
                .where((item) => !_unreadOnly || !widget.inbox.isRead(item))
                .toList();

            return CustomScrollView(
              slivers: [
                const SliverToBoxAdapter(child: _NotificationsHeader()),
                SliverFillRemaining(
                  hasScrollBody: false,
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: AppColors.surface,
                      borderRadius: const BorderRadius.vertical(
                        top: Radius.circular(AppRadius.xxl),
                      ),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(AppSpacing.md),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: AppSpacing.sm,
                            ),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Text.rich(
                                    TextSpan(
                                      children: [
                                        TextSpan(
                                          text: '$unread',
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                        TextSpan(
                                          text: tr(
                                            ' thông báo chưa đọc',
                                            ' unread notifications',
                                          ),
                                        ),
                                      ],
                                    ),
                                    style: AppTypography.bodyLG,
                                  ),
                                ),
                                const SizedBox(width: AppSpacing.sm),
                                TextButton(
                                  onPressed: unread == 0
                                      ? null
                                      : widget.inbox.markAllNotificationsRead,
                                  style: TextButton.styleFrom(
                                    backgroundColor: InboxUi.tint(0.045),
                                    minimumSize: const Size(0, 44),
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: AppSpacing.md,
                                    ),
                                    textStyle: AppTypography.labelLG,
                                  ),
                                  child: Text(
                                    tr('Đọc tất cả', 'Mark all read'),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          Padding(
                            padding: const EdgeInsets.fromLTRB(
                              AppSpacing.sm,
                              AppSpacing.md,
                              AppSpacing.sm,
                              AppSpacing.xxl,
                            ),
                            child: InboxFilters(
                              unreadOnly: _unreadOnly,
                              onChanged: (value) =>
                                  setState(() => _unreadOnly = value),
                            ),
                          ),
                          if (notifications.isEmpty)
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                vertical: AppSpacing.x3l,
                              ),
                              child: Text(
                                _unreadOnly
                                    ? tr(
                                        'Bạn đã đọc tất cả thông báo.',
                                        'You have read all notifications.',
                                      )
                                    : tr(
                                        'Chưa có thông báo.',
                                        'No notifications yet.',
                                      ),
                                style: AppTypography.bodyMD,
                                textAlign: TextAlign.center,
                              ),
                            ),
                          for (final item in notifications)
                            Padding(
                              padding: const EdgeInsets.only(
                                bottom: AppSpacing.sm,
                              ),
                              child: _NotificationTile(
                                item: item,
                                isRead: widget.inbox.isRead(item),
                                onTap: () {
                                  widget.inbox.markNotificationRead(item);
                                  final conversationId = item.conversationId;
                                  if (item.route case final route?) {
                                    context.push(route);
                                  } else if (conversationId != null) {
                                    context.push(
                                      RouteNames.chatThreadPath(conversationId),
                                    );
                                  }
                                },
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    ),
  );
}

class _NotificationsHeader extends StatelessWidget {
  const _NotificationsHeader();

  @override
  Widget build(BuildContext context) => Stack(
    children: [
      PositionedDirectional(
        end: 0,
        top: 0,
        bottom: 0,
        width: 192,
        child: Image.asset(
          'assets/images/inbox/bell.png',
          fit: BoxFit.contain,
          alignment: AlignmentDirectional.bottomEnd,
          excludeFromSemantics: true,
        ),
      ),
      Padding(
        padding: const EdgeInsetsDirectional.fromSTEB(
          AppSpacing.sm,
          AppSpacing.xs,
          AppSpacing.md,
          76,
        ),
        child: Row(
          children: [
            const InboxBackButton(),
            const SizedBox(width: AppSpacing.sm),
            Flexible(
              child: Text(
                tr('Thông báo', 'Notifications'),
                style: AppTypography.headingXL.copyWith(
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
          ],
        ),
      ),
    ],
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
      value: isRead ? tr('Đã đọc', 'Read') : tr('Chưa đọc', 'Unread'),
      child: Material(
        color: InboxUi.tint(isRead ? 0.015 : 0.075),
        borderRadius: AppRadius.cardLG,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: isMessage || !isRead ? onTap : null,
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 54,
                  height: 54,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: RadialGradient(
                      colors: [AppColors.surface, InboxUi.tint(0.12)],
                    ),
                  ),
                  child: Icon(
                    isMessage
                        ? Icons.chat_bubble_outline_rounded
                        : Icons.campaign_outlined,
                    color: AppColors.primary,
                    size: 28,
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(item.title, style: AppTypography.headingMD),
                      if (item.detail.isNotEmpty) ...[
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          item.detail,
                          style: AppTypography.sized(
                            13,
                          ).copyWith(color: AppColors.inkNavy),
                        ),
                      ],
                      const SizedBox(height: AppSpacing.xs),
                      Text(item.time, style: AppTypography.bodySM),
                    ],
                  ),
                ),
                if (!isRead)
                  const Padding(
                    padding: EdgeInsets.only(
                      left: AppSpacing.sm,
                      top: AppSpacing.sm,
                    ),
                    child: Badge(
                      smallSize: 12,
                      backgroundColor: AppColors.primary,
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
