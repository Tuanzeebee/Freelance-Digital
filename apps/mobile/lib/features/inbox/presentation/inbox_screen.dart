import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_shadows.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/prova_logo.dart';
import '../data/inbox_preview.dart';
import 'widgets/inbox_ui.dart';

class InboxScreen extends StatefulWidget {
  const InboxScreen({super.key, required this.inbox});

  final InboxPreview inbox;

  @override
  State<InboxScreen> createState() => _InboxScreenState();
}

class _InboxScreenState extends State<InboxScreen> {
  String _query = '';
  bool _unreadOnly = false;

  @override
  Widget build(BuildContext context) => Scaffold(
        body: DecoratedBox(
          decoration: BoxDecoration(gradient: InboxUi.background),
          child: SafeArea(
            bottom: false,
            child: ListenableBuilder(
              listenable: widget.inbox,
              builder: (context, _) {
                final conversations = widget.inbox.conversations.where((item) {
                  if (_unreadOnly && item.unreadCount == 0) return false;
                  return item.name.toLowerCase().contains(_query) ||
                      item.subject.toLowerCase().contains(_query);
                }).toList();

                return ListView(
                  keyboardDismissBehavior:
                      ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: const EdgeInsets.fromLTRB(
                    AppSpacing.md,
                    0,
                    AppSpacing.md,
                    AppSpacing.sm,
                  ),
                  children: [
                    _InboxHeader(inbox: widget.inbox),
                    Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppSpacing.xs,
                      ),
                      child: TextField(
                        onChanged: (value) =>
                            setState(() => _query = value.trim().toLowerCase()),
                        textInputAction: TextInputAction.search,
                        decoration: InputDecoration(
                          hintText: 'Tìm hội thoại',
                          prefixIcon: const Icon(Icons.search_rounded),
                          filled: true,
                          fillColor: InboxUi.tint(0.055),
                          contentPadding: const EdgeInsets.symmetric(
                            vertical: AppSpacing.md,
                          ),
                          border: InboxUi.fieldBorder,
                          enabledBorder: InboxUi.fieldBorder,
                          focusedBorder: OutlineInputBorder(
                            borderRadius: AppRadius.button,
                            borderSide:
                                const BorderSide(color: AppColors.primary),
                          ),
                        ),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(
                        AppSpacing.xs,
                        AppSpacing.lg,
                        AppSpacing.xs,
                        AppSpacing.lg,
                      ),
                      child: InboxFilters(
                        unreadOnly: _unreadOnly,
                        onChanged: (value) =>
                            setState(() => _unreadOnly = value),
                      ),
                    ),
                    if (conversations.isEmpty)
                      Padding(
                        padding: const EdgeInsets.symmetric(
                          vertical: AppSpacing.x3l,
                        ),
                        child: Text(
                          _query.isNotEmpty
                              ? 'Không tìm thấy hội thoại'
                              : 'Không có hội thoại chưa đọc',
                          textAlign: TextAlign.center,
                          style: AppTypography.bodyMD,
                        ),
                      ),
                    for (final item in conversations)
                      Padding(
                        padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                        child: _ConversationTile(conversation: item),
                      ),
                  ],
                );
              },
            ),
          ),
        ),
      );
}

class _InboxHeader extends StatelessWidget {
  const _InboxHeader({required this.inbox});

  final InboxPreview inbox;

  @override
  Widget build(BuildContext context) => Column(
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const ProvaWordmark(
                  markSize: 44,
                  textStyle: AppTypography.headingXL,
                  vaColor: AppColors.textPrimary,
                ),
                DecoratedBox(
                  decoration: BoxDecoration(
                    color: AppColors.surface,
                    shape: BoxShape.circle,
                    boxShadow: AppShadows.card,
                  ),
                  child: NotificationBell(
                    hasUnread: inbox.unreadNotifications > 0,
                    onTap: () => context.push(RouteNames.notifications),
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.md),
            child: Stack(
              alignment: AlignmentDirectional.centerEnd,
              children: [
                PositionedDirectional(
                  end: 0,
                  top: 0,
                  bottom: 0,
                  width: 118,
                  child: Image.asset(
                    'assets/images/inbox/mail.png',
                    fit: BoxFit.contain,
                    excludeFromSemantics: true,
                  ),
                ),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: Padding(
                    padding: const EdgeInsetsDirectional.fromSTEB(
                      AppSpacing.md,
                      AppSpacing.md,
                      108,
                      AppSpacing.xxl,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('Hộp thư',
                            style: AppTypography.displayLarge),
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          'Trao đổi về sản phẩm và công việc',
                          style: AppTypography.bodyMD.copyWith(
                            color: AppColors.darkBgMid,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      );
}

class _ConversationTile extends StatelessWidget {
  const _ConversationTile({required this.conversation});

  final PreviewConversation conversation;

  @override
  Widget build(BuildContext context) {
    final unread = conversation.unreadCount;
    final latest = conversation.latest;
    return Semantics(
      value: [
        if (conversation.isOnline) 'Đang hoạt động',
        if (unread > 0) '$unread tin nhắn chưa đọc',
      ].join(', '),
      child: Material(
        color: InboxUi.tint(unread > 0 ? 0.075 : 0.015),
        borderRadius: AppRadius.cardLG,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () {
            FocusManager.instance.primaryFocus?.unfocus();
            context.push(RouteNames.chatThreadPath(conversation.id));
          },
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.md,
              vertical: AppSpacing.md,
            ),
            child: Row(
              children: [
                InboxAvatar(
                  conversation: conversation,
                  size: 52,
                  showStatus: true,
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Text(
                              conversation.name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: AppTypography.headingMD,
                            ),
                          ),
                          const SizedBox(width: AppSpacing.xs),
                          Text(latest.time, style: AppTypography.bodySM),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  conversation.subject,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: AppTypography.labelLG.copyWith(
                                    color: AppColors.primary,
                                  ),
                                ),
                                const SizedBox(height: AppSpacing.xs),
                                Text(
                                  latest.text,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: AppTypography.bodySM.copyWith(
                                    color: AppColors.darkBgMid,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          if (unread > 0) ...[
                            const SizedBox(width: AppSpacing.sm),
                            ExcludeSemantics(
                              child: Badge.count(
                                count: unread,
                                largeSize: 24,
                                backgroundColor: AppColors.primary,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ],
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
