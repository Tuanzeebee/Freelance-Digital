import 'dart:async';

import 'package:flutter/material.dart';

import '../../../core/config/app_prefs.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_shadows.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/prova_logo.dart';
import '../../../shared/widgets/async_view.dart';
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
  bool _archived = false;

  @override
  void initState() {
    super.initState();
    widget.inbox.refresh();
  }

  Future<void> _newChat() async {
    final person = await showModalBottomSheet<ChatPerson>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _PeopleSearch(inbox: widget.inbox),
    );
    if (person == null || !mounted) return;
    try {
      final id = await widget.inbox.openWith(peerId: person.id);
      if (id != null && mounted) {
        await context.push(RouteNames.chatThreadPath(id));
      }
    } on Object catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(errorText(e))));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: DecoratedBox(
      decoration: BoxDecoration(gradient: InboxUi.background),
      child: SafeArea(
        bottom: false,
        child: ListenableBuilder(
          listenable: widget.inbox,
          builder: (context, _) {
            final source = _archived
                ? widget.inbox.archivedConversations
                : widget.inbox.conversations;
            final conversations = source.where((item) {
              if (!_archived && _unreadOnly && item.unreadCount == 0) {
                return false;
              }
              return item.name.toLowerCase().contains(_query) ||
                  item.subject.toLowerCase().contains(_query);
            }).toList();

            return ListView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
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
                      hintText: tr('Tìm hội thoại', 'Search conversations'),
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
                        borderSide: const BorderSide(color: AppColors.primary),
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
                  child: Row(
                    children: [
                      Expanded(
                        child: InboxFilters(
                          unreadOnly: _unreadOnly,
                          archived: _archived,
                          onChanged: (value) => setState(() {
                            _unreadOnly = value;
                            _archived = false;
                          }),
                          onArchived: () => setState(() => _archived = true),
                        ),
                      ),
                      if (widget.inbox.remote)
                        IconButton.filledTonal(
                          tooltip: tr('Nhắn tin mới', 'New message'),
                          onPressed: _newChat,
                          icon: const Icon(Icons.edit_square),
                        ),
                    ],
                  ),
                ),
                if (conversations.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(
                      vertical: AppSpacing.x3l,
                    ),
                    child: Text(
                      _query.isNotEmpty
                          ? tr(
                              'Không tìm thấy hội thoại',
                              'No conversation found',
                            )
                          : _archived
                          ? tr(
                              'Không có hội thoại lưu trữ',
                              'No archived conversations',
                            )
                          : _unreadOnly
                          ? tr(
                              'Không có hội thoại chưa đọc',
                              'No unread conversations',
                            )
                          : tr('Chưa có hội thoại', 'No conversations yet'),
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
            ProvaWordmark(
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
              // The art has a light ground: on the dark page its edges fade out.
              child: ShaderMask(
                blendMode: BlendMode.dstIn,
                shaderCallback: (bounds) => RadialGradient(
                  radius: 0.62,
                  colors: AppPrefs.dark
                      ? const [Colors.white, Colors.white, Colors.transparent]
                      : const [Colors.white, Colors.white, Colors.white],
                  stops: const [0, 0.55, 1],
                ).createShader(bounds),
                child: Image.asset(
                  'assets/images/inbox/mail.png',
                  fit: BoxFit.contain,
                  excludeFromSemantics: true,
                ),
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
                    Text(
                      tr('Hộp thư', 'Inbox'),
                      style: AppTypography.displayLarge,
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    Text(
                      tr(
                        'Trao đổi về sản phẩm và công việc',
                        'Talk about products and work',
                      ),
                      style: AppTypography.bodyMD.copyWith(
                        color: AppColors.inkNavy,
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
        if (conversation.isOnline) tr('Đang hoạt động', 'Active now'),
        if (unread > 0)
          tr('$unread tin nhắn chưa đọc', '$unread unread messages'),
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
                                    color: AppColors.inkNavy,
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

/// T18: find someone by name or @username to start a chat.
class _PeopleSearch extends StatefulWidget {
  const _PeopleSearch({required this.inbox});

  final InboxPreview inbox;

  @override
  State<_PeopleSearch> createState() => _PeopleSearchState();
}

class _PeopleSearchState extends State<_PeopleSearch> {
  Timer? _debounce;
  List<ChatPerson> _people = const [];
  String? _error;

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  void _search(String q) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () async {
      try {
        final people = await widget.inbox.searchPeople(q);
        if (mounted) {
          setState(() {
            _people = people;
            _error = null;
          });
        }
      } on Object catch (e) {
        if (mounted) setState(() => _error = errorText(e));
      }
    });
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(
      AppSpacing.lg,
      0,
      AppSpacing.lg,
      MediaQuery.viewInsetsOf(context).bottom + AppSpacing.lg,
    ),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(tr('Nhắn tin mới', 'New message'), style: AppTypography.headingLG),
        const SizedBox(height: AppSpacing.md),
        TextField(
          key: const Key('people-search'),
          autofocus: true,
          onChanged: _search,
          decoration: InputDecoration(
            hintText: tr('Tên hoặc @username', 'Name or @username'),
            prefixIcon: const Icon(Icons.search_rounded),
          ),
        ),
        if (_error case final e?)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.sm),
            child: Text(e, style: AppTypography.bodySM),
          ),
        ConstrainedBox(
          constraints: const BoxConstraints(maxHeight: 320),
          child: ListView(
            shrinkWrap: true,
            children: [
              for (final p in _people)
                ListTile(
                  title: Text(p.name.isEmpty ? '@${p.username}' : p.name),
                  subtitle: p.username.isEmpty ? null : Text('@${p.username}'),
                  onTap: () => Navigator.pop(context, p),
                ),
            ],
          ),
        ),
      ],
    ),
  );
}
