import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/prova_logo.dart';
import '../../../shared/widgets/section_header.dart';
import '../data/inbox_preview.dart';

class InboxScreen extends StatefulWidget {
  const InboxScreen({
    super.key,
    required this.inbox,
    required this.bottomNavigationBar,
  });

  final InboxPreview inbox;
  final Widget bottomNavigationBar;

  @override
  State<InboxScreen> createState() => _InboxScreenState();
}

class _InboxScreenState extends State<InboxScreen> {
  String _query = '';
  bool _unreadOnly = false;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.inbox,
        builder: (context, _) {
          final conversations =
              widget.inbox.conversations.where((conversation) {
            if (_unreadOnly && conversation.unreadCount == 0) return false;
            return conversation.name.toLowerCase().contains(_query) ||
                conversation.subject.toLowerCase().contains(_query);
          }).toList();

          return Scaffold(
            appBar: AppBar(
              title: const Text('Hộp thư'),
              automaticallyImplyLeading: false,
              centerTitle: false,
              titleSpacing: AppSpacing.screenH,
              actions: [
                NotificationBell(
                  hasUnread: widget.inbox.unreadNotifications > 0,
                  onTap: () => context.push(RouteNames.notifications),
                ),
                const SizedBox(width: AppSpacing.md),
              ],
            ),
            body: SafeArea(
              top: false,
              bottom: false,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.screenH,
                  AppSpacing.md,
                  AppSpacing.screenH,
                  AppSpacing.xl,
                ),
                children: [
                  Text('Trao đổi về sản phẩm và công việc',
                      style: AppTypography.bodyMD),
                  const SizedBox(height: AppSpacing.lg),
                  TextField(
                    onChanged: (query) =>
                        setState(() => _query = query.trim().toLowerCase()),
                    decoration: InputDecoration(
                      hintText: 'Tìm hội thoại',
                      prefixIcon: const Icon(Icons.search_rounded),
                      filled: true,
                      fillColor: AppColors.surfaceSecondary,
                      border: OutlineInputBorder(
                        borderRadius: AppRadius.cardMD,
                        borderSide: BorderSide.none,
                      ),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.md),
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
                  const SizedBox(height: AppSpacing.md),
                  if (conversations.isEmpty)
                    Padding(
                      padding:
                          const EdgeInsets.symmetric(vertical: AppSpacing.x3l),
                      child: Text(
                        _query.isNotEmpty
                            ? 'Không tìm thấy hội thoại'
                            : 'Không có hội thoại chưa đọc',
                        textAlign: TextAlign.center,
                        style: AppTypography.bodyMD,
                      ),
                    ),
                  for (final conversation in conversations)
                    Padding(
                      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                      child: _ConversationTile(conversation: conversation),
                    ),
                ],
              ),
            ),
            bottomNavigationBar: widget.bottomNavigationBar,
          );
        },
      );
}

class _ConversationTile extends StatelessWidget {
  const _ConversationTile({required this.conversation});

  final PreviewConversation conversation;

  @override
  Widget build(BuildContext context) {
    final unread = conversation.unreadCount;
    final latest = conversation.latest;
    return Material(
      color: unread > 0
          ? AppColors.primary.withValues(alpha: 0.05)
          : AppColors.surfaceSecondary,
      borderRadius: AppRadius.cardMD,
      clipBehavior: Clip.antiAlias,
      child: ListTile(
        onTap: () => context.push(RouteNames.chatThreadPath(conversation.id)),
        leading: StatusAvatar(initials: conversation.initials),
        title: Text(conversation.name,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.headingSM),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(conversation.subject,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style:
                    AppTypography.labelSM.copyWith(color: AppColors.primary)),
            Text(latest.text,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppTypography.bodySM),
          ],
        ),
        isThreeLine: true,
        trailing: Column(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(latest.time, style: AppTypography.labelSM),
            if (unread > 0) ...[
              const SizedBox(height: AppSpacing.xs),
              Semantics(
                label: '$unread tin nhắn chưa đọc',
                excludeSemantics: true,
                child: Badge.count(
                    count: unread, backgroundColor: AppColors.primary),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
