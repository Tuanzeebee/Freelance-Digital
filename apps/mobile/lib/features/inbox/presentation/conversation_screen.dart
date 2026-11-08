import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/section_header.dart';
import '../data/inbox_preview.dart';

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
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) widget.inbox.markConversationRead(widget.conversation);
    });
  }

  @override
  void dispose() {
    _composer.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _send() {
    final text = _composer.text.trim();
    if (text.isEmpty) return;
    widget.inbox.sendMessage(widget.conversation, text);
    _composer.clear();
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          leading: IconButton(
            tooltip: 'Quay lại',
            onPressed: () =>
                context.canPop() ? context.pop() : context.go(RouteNames.home),
            icon: const Icon(Icons.arrow_back_rounded),
          ),
          centerTitle: false,
          titleSpacing: 0,
          title: Row(children: [
            StatusAvatar(initials: widget.conversation.initials, size: 36),
            const SizedBox(width: AppSpacing.md),
            Flexible(
              child: Text(widget.conversation.name,
                  maxLines: 1, overflow: TextOverflow.ellipsis),
            ),
          ]),
        ),
        body: SafeArea(
          top: false,
          child: Column(children: [
            Expanded(
              child: ListenableBuilder(
                listenable: widget.inbox,
                builder: (context, _) {
                  final messages =
                      widget.conversation.messages.reversed.toList();
                  return ListView(
                    controller: _scroll,
                    reverse: true,
                    padding: const EdgeInsets.all(AppSpacing.screenH),
                    children: [
                      for (final message in messages)
                        _MessageBubble(message: message),
                      Padding(
                        padding: const EdgeInsets.only(bottom: AppSpacing.xl),
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            color: AppColors.surfaceSecondary,
                            borderRadius: AppRadius.cardMD,
                          ),
                          child: Padding(
                            padding: const EdgeInsets.all(AppSpacing.md),
                            child: Row(children: [
                              const Icon(Icons.layers_outlined,
                                  color: AppColors.primary),
                              const SizedBox(width: AppSpacing.md),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Text('Đang trao đổi về',
                                        style: AppTypography.labelSM),
                                    Text(widget.conversation.subject,
                                        style: AppTypography.labelLG),
                                  ],
                                ),
                              ),
                            ]),
                          ),
                        ),
                      ),
                    ],
                  );
                },
              ),
            ),
            const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.screenH,
                vertical: AppSpacing.sm,
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Expanded(
                    child: TextField(
                      controller: _composer,
                      minLines: 1,
                      maxLines: 3,
                      keyboardType: TextInputType.multiline,
                      decoration: InputDecoration(
                        hintText: 'Nhập tin nhắn…',
                        filled: true,
                        fillColor: AppColors.surfaceSecondary,
                        border: OutlineInputBorder(
                          borderRadius: AppRadius.cardMD,
                          borderSide: BorderSide.none,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  ValueListenableBuilder<TextEditingValue>(
                    valueListenable: _composer,
                    builder: (context, value, _) => IconButton.filled(
                      tooltip: 'Gửi tin nhắn',
                      onPressed: value.text.trim().isEmpty ? null : _send,
                      icon: const Icon(Icons.send_rounded),
                    ),
                  ),
                ],
              ),
            ),
          ]),
        ),
      );
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble({required this.message});

  final PreviewMessage message;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
        builder: (context, constraints) => Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.md),
          child: Align(
            alignment:
                message.isMine ? Alignment.centerRight : Alignment.centerLeft,
            child: ConstrainedBox(
              constraints:
                  BoxConstraints(maxWidth: constraints.maxWidth * 0.82),
              child: Column(
                crossAxisAlignment: message.isMine
                    ? CrossAxisAlignment.end
                    : CrossAxisAlignment.start,
                children: [
                  DecoratedBox(
                    decoration: BoxDecoration(
                      color: message.isMine
                          ? AppColors.primary
                          : AppColors.surfaceSecondary,
                      borderRadius: AppRadius.cardMD,
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(AppSpacing.md),
                      child: Text(message.text,
                          style: AppTypography.bodyMD.copyWith(
                            color: message.isMine
                                ? AppColors.textOnDark
                                : AppColors.textPrimary,
                          )),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xs),
                  Text(message.time, style: AppTypography.labelSM),
                ],
              ),
            ),
          ),
        ),
      );
}
