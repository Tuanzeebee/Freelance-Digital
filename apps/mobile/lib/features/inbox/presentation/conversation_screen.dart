import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_shadows.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/network/api_exception.dart';
import '../../../shared/widgets/async_view.dart';
import '../data/call_controller.dart';
import '../data/inbox_preview.dart';
import '../data/safety_repository.dart';
import 'widgets/inbox_ui.dart';
import 'widgets/safety_sheets.dart';
import '../../../core/config/app_prefs.dart';

/// Finds a server thread that is not in the loaded list yet.
class ConversationLoader extends StatefulWidget {
  const ConversationLoader({super.key, required this.inbox, required this.id});

  final InboxPreview inbox;
  final String id;

  @override
  State<ConversationLoader> createState() => _ConversationLoaderState();
}

class _ConversationLoaderState extends State<ConversationLoader> {
  late final _found = widget.inbox.fetchConversation(widget.id);

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: _found,
    builder: (context, snap) => switch (snap) {
      AsyncSnapshot(:final data?) => ConversationScreen(
        inbox: widget.inbox,
        conversation: data,
      ),
      AsyncSnapshot(connectionState: ConnectionState.done) => Scaffold(
        body: SafeArea(
          child: Column(
            children: [
              const Align(
                alignment: Alignment.centerLeft,
                child: InboxBackButton(),
              ),
              Expanded(
                child: Center(
                  child: Text(
                    tr('Không tìm thấy hội thoại.', 'Conversation not found.'),
                    style: AppTypography.bodyMD,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
      _ => const Scaffold(body: Center(child: CircularProgressIndicator())),
    },
  );
}

class ConversationScreen extends StatefulWidget {
  const ConversationScreen({
    super.key,
    required this.inbox,
    required this.conversation,
  });

  final InboxPreview inbox;
  final PreviewConversation conversation;

  @override
  State<ConversationScreen> createState() => _ConversationScreenState();
}

class _ConversationScreenState extends State<ConversationScreen> {
  final _composer = TextEditingController();
  final _scroll = ScrollController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) return;
      if (widget.inbox.remote) {
        try {
          await widget.inbox.loadMessages(widget.conversation);
        } on Object catch (e) {
          if (mounted) _showFeedback(errorText(e));
        }
        if (!mounted) return;
      }
      widget.inbox.markConversationRead(widget.conversation);
      _scrollToLatest();
    });
  }

  @override
  void dispose() {
    _composer.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _scrollToLatest() {
    if (_scroll.hasClients) _scroll.jumpTo(_scroll.position.maxScrollExtent);
  }

  Future<void> _send() async {
    final text = _composer.text.trim();
    if (text.isEmpty) return;
    _composer.clear();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _scrollToLatest();
    });
    try {
      await widget.inbox.send(widget.conversation, text);
    } on ApiException catch (e) {
      if (!mounted) return;
      _composer.text = text;
      if (e.code == 'CHAT_BLOCKED') {
        widget.inbox.markUnreachable(widget.conversation);
      } else {
        _showFeedback(e.message);
      }
    } on Object catch (e) {
      if (!mounted) return;
      _composer.text = text;
      _showFeedback(errorText(e));
    }
  }

  void _toggleArchive() {
    final archived = !widget.conversation.archived;
    widget.inbox.setArchived(widget.conversation, archived);
    _showFeedback(
      archived
          ? tr('Đã lưu trữ hội thoại', 'Conversation archived')
          : tr(
              'Đã đưa hội thoại về hộp thư',
              'Conversation moved back to the inbox',
            ),
    );
  }

  void _block() => blockUser(
    context,
    widget.inbox,
    accountId: widget.conversation.safetyId,
    name: widget.conversation.name,
  );

  void _unblock() => unblockUser(
    context,
    widget.inbox,
    accountId: widget.conversation.safetyId,
    name: widget.conversation.name,
  );

  void _report(ReportKind kind, String targetId) => showReportSheet(
    context,
    kind: kind,
    targetId: targetId,
    onBlock: widget.conversation.blockedByMe ? null : _block,
  );

  Future<void> _messageActions(PreviewMessage message) async {
    final report = await showModalBottomSheet<bool>(
      context: context,
      showDragHandle: true,
      builder: (sheet) => SafeArea(
        child: ListTile(
          leading: const Icon(Icons.flag_outlined),
          title: Text(tr('Báo cáo tin nhắn', 'Report message')),
          onTap: () => Navigator.pop(sheet, true),
        ),
      ),
    );
    if (report == true && mounted) _report(ReportKind.message, message.id);
  }

  /// Own messages cannot be reported, and a thread's placeholder preview has
  /// no server id until its messages load.
  bool _reportable(PreviewMessage message) =>
      !message.isMine && (message.id.isNotEmpty || !widget.inbox.remote);

  Future<void> _call() async {
    final calls = widget.inbox.calls;
    if (calls == null) {
      return _showFeedback(
        tr(
          'Gọi thoại và video có khi đăng nhập tài khoản Prova.',
          'Voice and video calls work once you sign in to Prova.',
        ),
      );
    }
    final media = await showModalBottomSheet<CallMedia>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.call_outlined),
              title: Text(tr('Gọi thoại', 'Voice call')),
              onTap: () => Navigator.pop(context, CallMedia.audio),
            ),
            ListTile(
              leading: const Icon(Icons.videocam_outlined),
              title: Text(tr('Gọi video', 'Video call')),
              onTap: () => Navigator.pop(context, CallMedia.video),
            ),
          ],
        ),
      ),
    );
    if (media == null) return;
    await calls.start(widget.conversation.id, widget.conversation.name, media);
  }

  void _showFeedback(String text) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));
  }

  Future<void> _copySubject() async {
    await Clipboard.setData(ClipboardData(text: widget.conversation.subject));
    if (mounted) _showFeedback(tr('Đã sao chép chủ đề', 'Topic copied'));
  }

  Future<void> _pickEmoji() async {
    const emojis = ['😊', '👍', '❤️', '🙌', '🎉', '🙏'];
    final emoji = await showModalBottomSheet<String>(
      context: context,
      useSafeArea: true,
      builder: (sheetContext) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.xl),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                tr('Chọn biểu cảm', 'Pick an emoji'),
                style: AppTypography.headingLG,
              ),
              const SizedBox(height: AppSpacing.md),
              Wrap(
                spacing: AppSpacing.sm,
                runSpacing: AppSpacing.sm,
                children: [
                  for (final emoji in emojis)
                    TextButton(
                      style: TextButton.styleFrom(
                        minimumSize: const Size(44, 44),
                        padding: EdgeInsets.zero,
                        textStyle: AppTypography.headingXL,
                      ),
                      onPressed: () => Navigator.of(sheetContext).pop(emoji),
                      child: Text(emoji),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
    if (!mounted || emoji == null) return;
    final value = _composer.value;
    final selection = value.selection;
    final start = selection.isValid ? selection.start : value.text.length;
    final end = selection.isValid ? selection.end : value.text.length;
    _composer.value = TextEditingValue(
      text: value.text.replaceRange(start, end, emoji),
      selection: TextSelection.collapsed(offset: start + emoji.length),
    );
  }

  String _day(PreviewMessage message) =>
      message.time == tr('Hôm qua', 'Yesterday')
      ? tr('Hôm qua', 'Yesterday')
      : tr('Hôm nay', 'Today');

  @override
  Widget build(BuildContext context) => Scaffold(
    body: DecoratedBox(
      decoration: BoxDecoration(gradient: InboxUi.background),
      child: SafeArea(
        child: Column(
          children: [
            ListenableBuilder(
              listenable: widget.inbox,
              builder: (context, _) => _ConversationHeader(
                conversation: widget.conversation,
                onCall: _call,
                onCopySubject: _copySubject,
                onArchive: _toggleArchive,
                onReport: () =>
                    _report(ReportKind.user, widget.conversation.safetyId),
                onToggleBlock: widget.conversation.blockedByMe
                    ? _unblock
                    : _block,
              ),
            ),
            Expanded(
              child: ListenableBuilder(
                listenable: widget.inbox,
                builder: (context, _) {
                  final messages = widget.conversation.messages;
                  return ListView(
                    controller: _scroll,
                    keyboardDismissBehavior:
                        ScrollViewKeyboardDismissBehavior.onDrag,
                    padding: const EdgeInsets.fromLTRB(
                      AppSpacing.lg,
                      AppSpacing.lg,
                      AppSpacing.lg,
                      AppSpacing.lg,
                    ),
                    children: [
                      _ConversationTopic(subject: widget.conversation.subject),
                      const SizedBox(height: AppSpacing.xxl),
                      for (final (index, message) in messages.indexed) ...[
                        if (index == 0 ||
                            _day(messages[index - 1]) != _day(message))
                          _ConversationDay(label: _day(message)),
                        GestureDetector(
                          onLongPress: _reportable(message)
                              ? () => _messageActions(message)
                              : null,
                          child: _MessageBubble(
                            message: message,
                            conversation: widget.conversation,
                          ),
                        ),
                      ],
                    ],
                  );
                },
              ),
            ),
            ListenableBuilder(
              listenable: widget.inbox,
              builder: (context, _) => widget.conversation.canMessage
                  ? _ConversationComposer(
                      controller: _composer,
                      onAttach: () => _showFeedback(
                        tr(
                          'Gửi tệp trong chat chưa có trên ứng dụng. Hãy gửi từ web Prova.',
                          'Sending files in chat is not in the app yet. Send them from the Prova web.',
                        ),
                      ),
                      onEmoji: _pickEmoji,
                      onSend: _send,
                    )
                  : _ClosedComposer(
                      onUnblock: widget.conversation.blockedByMe
                          ? _unblock
                          : null,
                    ),
            ),
          ],
        ),
      ),
    ),
  );
}

class _ConversationHeader extends StatelessWidget {
  const _ConversationHeader({
    required this.conversation,
    required this.onCall,
    required this.onCopySubject,
    required this.onArchive,
    required this.onReport,
    required this.onToggleBlock,
  });

  final PreviewConversation conversation;
  final VoidCallback onCall;
  final VoidCallback onCopySubject;
  final VoidCallback onArchive;
  final VoidCallback onReport;
  final VoidCallback onToggleBlock;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(
      AppSpacing.sm,
      AppSpacing.xs,
      AppSpacing.md,
      AppSpacing.xs,
    ),
    child: Row(
      children: [
        const InboxBackButton(),
        InboxAvatar(conversation: conversation, size: 46, showStatus: true),
        const SizedBox(width: AppSpacing.md),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                conversation.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppTypography.headingLG,
              ),
              if (conversation.isOnline)
                Text(
                  tr('Đang hoạt động', 'Active now'),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.bodySM.copyWith(
                    color: AppColors.inkNavy,
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(width: AppSpacing.xs),
        if (conversation.canMessage) ...[
          DecoratedBox(
            decoration: _actionSurface,
            child: IconButton(
              tooltip: tr('Gọi điện', 'Call'),
              onPressed: onCall,
              icon: const Icon(Icons.call_outlined),
            ),
          ),
          const SizedBox(width: AppSpacing.xs),
        ],
        DecoratedBox(
          decoration: _actionSurface,
          child: PopupMenuButton<_ConversationAction>(
            tooltip: tr('Tùy chọn hội thoại', 'Conversation options'),
            icon: const Icon(Icons.more_horiz_rounded),
            onSelected: (action) => switch (action) {
              _ConversationAction.copySubject => onCopySubject(),
              _ConversationAction.archive => onArchive(),
              _ConversationAction.report => onReport(),
              _ConversationAction.block => onToggleBlock(),
            },
            itemBuilder: (context) => [
              PopupMenuItem(
                value: _ConversationAction.copySubject,
                child: Text(tr('Sao chép chủ đề', 'Copy topic')),
              ),
              PopupMenuItem(
                value: _ConversationAction.archive,
                child: Text(
                  conversation.archived
                      ? tr('Bỏ lưu trữ', 'Unarchive')
                      : tr('Lưu trữ hội thoại', 'Archive conversation'),
                ),
              ),
              PopupMenuItem(
                value: _ConversationAction.report,
                child: Text(tr('Báo cáo', 'Report')),
              ),
              PopupMenuItem(
                value: _ConversationAction.block,
                child: Text(
                  conversation.blockedByMe
                      ? tr('Bỏ chặn', 'Unblock')
                      : tr('Chặn', 'Block'),
                ),
              ),
            ],
          ),
        ),
      ],
    ),
  );

  static final _actionSurface = BoxDecoration(
    color: AppColors.surface,
    shape: BoxShape.circle,
    boxShadow: AppShadows.card,
  );
}

enum _ConversationAction { copySubject, archive, report, block }

/// Replaces the composer when messages cannot be sent. Only the person who
/// blocked sees why; [onUnblock] is null for everyone else.
class _ClosedComposer extends StatelessWidget {
  const _ClosedComposer({required this.onUnblock});

  final VoidCallback? onUnblock;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: AppColors.surface,
      borderRadius: const BorderRadius.vertical(
        top: Radius.circular(AppRadius.xxl),
      ),
      border: Border(top: BorderSide(color: InboxUi.tint(0.03))),
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.lg,
        vertical: AppSpacing.sm,
      ),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 44),
        child: Row(
          children: [
            Expanded(
              child: Text(
                onUnblock == null
                    ? tr(
                        'Không thể gửi tin nhắn trong cuộc trò chuyện này.',
                        'You cannot send messages in this conversation.',
                      )
                    : tr('Bạn đã chặn người này', 'You blocked this person'),
                style: AppTypography.bodyMD,
              ),
            ),
            if (onUnblock != null)
              TextButton(
                onPressed: onUnblock,
                child: Text(tr('Bỏ chặn', 'Unblock')),
              ),
          ],
        ),
      ),
    ),
  );
}

class _ConversationTopic extends StatelessWidget {
  const _ConversationTopic({required this.subject});

  final String subject;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      borderRadius: AppRadius.cardLG,
      gradient: LinearGradient(
        colors: [InboxUi.tint(0.045), InboxUi.tint(0.10)],
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
      ),
    ),
    child: Padding(
      padding: const EdgeInsets.all(AppSpacing.md),
      child: Row(
        children: [
          CircleAvatar(
            radius: 24,
            backgroundColor: InboxUi.tint(0.06),
            foregroundColor: AppColors.primary,
            child: const Icon(Icons.layers_outlined, size: 28),
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  tr('Đang trao đổi về', 'Talking about'),
                  style: AppTypography.labelLG,
                ),
                Text(
                  subject,
                  style: AppTypography.headingMD.copyWith(
                    color: AppColors.primary,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}

class _ConversationDay extends StatelessWidget {
  const _ConversationDay({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: AppSpacing.lg),
    child: Center(
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: InboxUi.tint(0.03),
          borderRadius: AppRadius.chip,
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.lg,
            vertical: AppSpacing.xs,
          ),
          child: Text(label, style: AppTypography.labelLG),
        ),
      ),
    ),
  );
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble({required this.message, required this.conversation});

  final PreviewMessage message;
  final PreviewConversation conversation;

  @override
  Widget build(BuildContext context) {
    final isMine = message.isMine;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.xl),
      child: LayoutBuilder(
        builder: (context, constraints) => Row(
          mainAxisAlignment: isMine
              ? MainAxisAlignment.end
              : MainAxisAlignment.start,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (!isMine) ...[
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.sm),
                child: InboxAvatar(conversation: conversation, size: 34),
              ),
              const SizedBox(width: AppSpacing.sm),
            ],
            ConstrainedBox(
              constraints: BoxConstraints(
                maxWidth: constraints.maxWidth * 0.76,
              ),
              child: Column(
                crossAxisAlignment: isMine
                    ? CrossAxisAlignment.end
                    : CrossAxisAlignment.start,
                children: [
                  DecoratedBox(
                    decoration: BoxDecoration(
                      color: isMine ? null : InboxUi.tint(0.037),
                      gradient: isMine ? InboxUi.actionGradient : null,
                      borderRadius: AppRadius.cardLG,
                    ),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppSpacing.lg,
                        vertical: AppSpacing.sm,
                      ),
                      child: Text(
                        _bubbleText(message),
                        style: AppTypography.bodyLG.copyWith(
                          color: isMine
                              ? AppColors.textOnDark
                              : AppColors.textPrimary,
                        ),
                      ),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(
                      AppSpacing.sm,
                      AppSpacing.xs,
                      AppSpacing.xs,
                      0,
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Flexible(
                          child: Text(
                            message.time,
                            style: AppTypography.bodySM,
                          ),
                        ),
                        if (isMine) ...[
                          const SizedBox(width: AppSpacing.xs),
                          conversation.seen(message)
                              ? Icon(
                                  Icons.done_all_rounded,
                                  size: 16,
                                  color: AppColors.primary,
                                  semanticLabel: tr('Đã xem', 'Seen'),
                                )
                              : Icon(
                                  Icons.check_rounded,
                                  size: 16,
                                  color: AppColors.primary,
                                  semanticLabel: tr('Đã gửi', 'Sent'),
                                ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ConversationComposer extends StatelessWidget {
  const _ConversationComposer({
    required this.controller,
    required this.onAttach,
    required this.onEmoji,
    required this.onSend,
  });

  final TextEditingController controller;
  final VoidCallback onAttach;
  final VoidCallback onEmoji;
  final VoidCallback onSend;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: AppColors.surface,
      borderRadius: const BorderRadius.vertical(
        top: Radius.circular(AppRadius.xxl),
      ),
      border: Border(top: BorderSide(color: InboxUi.tint(0.03))),
    ),
    child: Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.md,
        AppSpacing.xs,
        AppSpacing.md,
        AppSpacing.sm,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          IconButton.filledTonal(
            tooltip: tr('Đính kèm', 'Attach'),
            style: IconButton.styleFrom(
              minimumSize: const Size(44, 44),
              backgroundColor: InboxUi.tint(0.045),
              foregroundColor: AppColors.inkNavy,
            ),
            onPressed: onAttach,
            icon: const Icon(Icons.add_rounded),
          ),
          const SizedBox(width: AppSpacing.xs),
          Expanded(
            child: TextField(
              controller: controller,
              minLines: 1,
              maxLines: 3,
              keyboardType: TextInputType.multiline,
              style: AppTypography.bodyMD.copyWith(
                color: AppColors.textPrimary,
              ),
              decoration: InputDecoration(
                hintText: tr('Nhập tin nhắn…', 'Type a message…'),
                filled: true,
                fillColor: InboxUi.tint(0.037),
                contentPadding: const EdgeInsetsDirectional.fromSTEB(
                  AppSpacing.lg,
                  AppSpacing.md,
                  0,
                  AppSpacing.md,
                ),
                border: InboxUi.fieldBorder,
                enabledBorder: InboxUi.fieldBorder,
                focusedBorder: OutlineInputBorder(
                  borderRadius: AppRadius.button,
                  borderSide: const BorderSide(color: AppColors.primary),
                ),
                suffixIcon: IconButton(
                  tooltip: tr('Biểu cảm', 'Emoji'),
                  onPressed: onEmoji,
                  icon: const Icon(Icons.sentiment_satisfied_alt_rounded),
                ),
              ),
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
          ValueListenableBuilder<TextEditingValue>(
            valueListenable: controller,
            builder: (context, value, _) => IconButton.filled(
              tooltip: tr('Gửi tin nhắn', 'Send message'),
              onPressed: value.text.trim().isEmpty ? null : onSend,
              style: IconButton.styleFrom(
                minimumSize: const Size(44, 44),
                backgroundColor: AppColors.primary,
                foregroundColor: AppColors.textOnDark,
                disabledBackgroundColor: InboxUi.tint(0.12),
                disabledForegroundColor: AppColors.primary,
              ),
              icon: const Icon(Icons.send_rounded),
            ),
          ),
        ],
      ),
    ),
  );
}

/// A file shows its name; a caption follows on the next line.
String _bubbleText(PreviewMessage message) {
  final file = message.attachment;
  if (file == null || file.isEmpty) return message.text;
  final caption = message.text == tr('Đã gửi một tệp', 'Sent a file')
      ? ''
      : message.text;
  return caption.isEmpty ? '📎 $file' : '📎 $file\n$caption';
}
