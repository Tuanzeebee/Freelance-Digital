import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../shared/widgets/async_view.dart';
import '../../data/inbox_preview.dart';
import '../../data/safety_repository.dart';
import '../../../../core/config/app_prefs.dart';

Map<ReportKind, String> get _titles => {
  ReportKind.user: tr('Báo cáo người dùng', 'Report user'),
  ReportKind.message: tr('Báo cáo tin nhắn', 'Report message'),
  ReportKind.job: tr('Báo cáo job', 'Report job'),
};

/// Reports a person, message or job. [onBlock] adds the `Chặn người này`
/// offer after the report is received.
Future<void> showReportSheet(
  BuildContext context, {
  required ReportKind kind,
  required String targetId,
  VoidCallback? onBlock,
}) async {
  final block = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (_) =>
        _ReportSheet(kind: kind, targetId: targetId, canBlock: onBlock != null),
  );
  if (block == true) onBlock?.call();
}

class _ReportSheet extends ConsumerStatefulWidget {
  const _ReportSheet({
    required this.kind,
    required this.targetId,
    required this.canBlock,
  });

  final ReportKind kind;
  final String targetId;
  final bool canBlock;

  @override
  ConsumerState<_ReportSheet> createState() => _ReportSheetState();
}

class _ReportSheetState extends ConsumerState<_ReportSheet> {
  final _note = TextEditingController();
  String? _reason;
  String? _error;
  bool _busy = false;
  bool _done = false;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(safetyRepositoryProvider)
          .report(
            kind: widget.kind,
            targetId: widget.targetId,
            reason: _reason!,
            note: _note.text,
          );
      if (mounted) setState(() => _done = true);
    } on Object catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget get _received => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Text(
        tr(
          'Đã nhận báo cáo. Prova sẽ xem xét.',
          'Report received. Prova will review it.',
        ),
        style: AppTypography.headingLG,
      ),
      const SizedBox(height: AppSpacing.xl),
      if (widget.canBlock) ...[
        OutlinedButton(
          onPressed: () => Navigator.pop(context, true),
          child: Text(tr('Chặn người này', 'Block this person')),
        ),
        const SizedBox(height: AppSpacing.sm),
      ],
      FilledButton(
        onPressed: () => Navigator.pop(context),
        child: const Text('Xong'),
      ),
    ],
  );

  Widget get _form => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Text(_titles[widget.kind]!, style: AppTypography.headingLG),
      const SizedBox(height: AppSpacing.sm),
      RadioGroup<String>(
        groupValue: _reason,
        onChanged: (value) => setState(() => _reason = value),
        child: Column(
          children: [
            for (final (value, label) in reportReasons)
              RadioListTile<String>(
                value: value,
                title: Text(label),
                contentPadding: EdgeInsets.zero,
              ),
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.sm),
      TextField(
        controller: _note,
        minLines: 2,
        maxLines: 4,
        maxLength: reportNoteMax,
        decoration: InputDecoration(
          labelText: tr('Ghi chú (không bắt buộc)', 'Note (optional)'),
        ),
      ),
      if (_error case final error?) ...[
        const SizedBox(height: AppSpacing.xs),
        Text(
          error,
          style: AppTypography.bodySM.copyWith(color: AppColors.error),
        ),
      ],
      const SizedBox(height: AppSpacing.md),
      FilledButton(
        onPressed: _reason == null || _busy ? null : _send,
        child: Text(tr('Gửi báo cáo', 'Send report')),
      ),
    ],
  );

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    padding: EdgeInsets.fromLTRB(
      AppSpacing.xl,
      0,
      AppSpacing.xl,
      AppSpacing.xl + MediaQuery.viewInsetsOf(context).bottom,
    ),
    child: _done ? _received : _form,
  );
}

/// The `⋯` button of screens whose only extra action is reporting.
class ReportMenuButton extends StatelessWidget {
  const ReportMenuButton({super.key, required this.onReport});

  final VoidCallback onReport;

  @override
  Widget build(BuildContext context) => PopupMenuButton<void>(
    tooltip: tr('Tuỳ chọn khác', 'More options'),
    icon: const Icon(Icons.more_horiz_rounded),
    itemBuilder: (_) => [
      PopupMenuItem<void>(
        onTap: onReport,
        child: Text(tr('Báo cáo', 'Report')),
      ),
    ],
  );
}

/// Asks first, because a block also stops calls and the other person is not
/// told about it. [announce] confirms it on screens that do not change.
Future<void> blockUser(
  BuildContext context,
  InboxPreview inbox, {
  required String accountId,
  required String name,
  bool announce = false,
}) async {
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (dialog) => AlertDialog(
      title: Text(tr('Chặn $name?', 'Block $name?')),
      content: Text(
        tr(
          'Hai bên sẽ không nhắn tin hoặc gọi cho nhau được. $name không nhận được thông báo về việc này.',
          'Neither of you will be able to message or call the other. $name is not told about this.',
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(dialog),
          child: Text(tr('Huỷ', 'Cancel')),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(dialog, true),
          child: Text(tr('Chặn', 'Block')),
        ),
      ],
    ),
  );
  if (confirmed != true || !context.mounted) return;
  await _setBlocked(
    context,
    inbox,
    accountId,
    name,
    true,
    done: announce ? tr('Đã chặn $name', 'Blocked $name') : null,
  );
}

Future<void> unblockUser(
  BuildContext context,
  InboxPreview inbox, {
  required String accountId,
  required String name,
}) => _setBlocked(context, inbox, accountId, name, false);

Future<void> _setBlocked(
  BuildContext context,
  InboxPreview inbox,
  String accountId,
  String name,
  bool blocked, {
  String? done,
}) async {
  final container = ProviderScope.containerOf(context, listen: false);
  final messenger = ScaffoldMessenger.of(context);
  var text = done;
  try {
    final repo = container.read(safetyRepositoryProvider);
    await (blocked
        ? repo.block(accountId, name: name)
        : repo.unblock(accountId));
    await inbox.applyBlock(accountId, blocked: blocked);
    container.invalidate(blockedUsersProvider);
  } on Object catch (e) {
    text = errorText(e);
  }
  if (text == null) return;
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));
}
