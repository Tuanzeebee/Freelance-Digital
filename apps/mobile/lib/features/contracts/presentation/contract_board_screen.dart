import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/router/route_names.dart';
import '../../../shared/widgets/async_view.dart';
import '../../jobs/presentation/widgets/job_workspace_ui.dart';
import '../../jobs/presentation/widgets/jobs_ui.dart';
import '../data/board_models.dart';
import '../data/contract_rules.dart';
import '../data/contracts_repository.dart';
import '../providers/contracts_providers.dart';
import 'widgets/contract_sheets.dart';

/// The task board of a signed contract (ADR-018), column by column for a
/// phone: the freelancer creates it from a template, adds cards, moves them
/// on and archives them; the client follows along read-only. Card details
/// and checklists are edited on web.
class ContractBoardScreen extends ConsumerStatefulWidget {
  const ContractBoardScreen({super.key, required this.contractId});
  final String contractId;

  @override
  ConsumerState<ContractBoardScreen> createState() =>
      _ContractBoardScreenState();
}

class _ContractBoardScreenState extends ConsumerState<ContractBoardScreen> {
  bool _busy = false;
  String? _template;

  String get _id => widget.contractId;

  Future<void> _write(
    Future<BoardView> Function(ContractsRepository r) write,
  ) async {
    setState(() => _busy = true);
    try {
      await ref.read(contractBoardProvider(_id).notifier).run(write);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(SnackBar(content: Text(contractErrorText(e))));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _addCard(BoardColumn column) async {
    final title = await askReason(
      context,
      title: 'Thêm thẻ vào "${column.name}"',
      hint: 'Tên công việc',
      action: 'Thêm thẻ',
      max: 120,
    );
    if (title == null) return;
    await _write((r) => r.addCard(_id, column.id, title));
  }

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(contractBoardProvider(_id));
    return JobWorkspaceFrame(
      title: 'Bảng task',
      backFallback: RouteNames.contractPath(_id),
      children: [
        AsyncView(
          value: value,
          onRetry: () => ref.invalidate(contractBoardProvider(_id)),
          data: (b) => b.exists ? _board(b) : _create(b),
        ),
      ],
    );
  }

  Widget _create(BoardView b) {
    if (!b.writer) {
      return JobPanel(
        child: Text(
          'Freelancer chưa tạo bảng task cho hợp đồng này.',
          style: workspaceText(12),
        ),
      );
    }
    final template = _template ?? b.suggestedTemplate;
    return JobPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Tạo bảng task', style: workspaceText(13, strong: true)),
          const SizedBox(height: 4),
          Text(
            'Chọn mẫu cột phù hợp với công việc. Client xem được tiến độ trên bảng.',
            style: workspaceText(11.5),
          ),
          RadioGroup<String>(
            groupValue: template,
            onChanged: (t) => setState(() => _template = t),
            child: Column(
              children: [
                for (final e in boardTemplates.entries)
                  RadioListTile<String>(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    value: e.key,
                    title: Text(e.value, style: workspaceText(12.5)),
                  ),
              ],
            ),
          ),
          JobAction(
            label: 'Tạo bảng',
            onPressed: _busy || b.locked
                ? null
                : () => _write((r) => r.createBoard(_id, template)),
          ),
        ],
      ),
    );
  }

  Widget _board(BoardView b) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      JobPanel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Hoàn thành ${b.percent}%',
                    style: workspaceText(13, strong: true),
                  ),
                ),
                if (b.overdue > 0)
                  WorkspaceBadge('${b.overdue} thẻ quá hạn', neutral: true),
              ],
            ),
            const SizedBox(height: 6),
            LinearProgressIndicator(value: b.percent / 100),
            if (b.locked) ...[
              const SizedBox(height: 6),
              Text(
                'Hợp đồng đã kết thúc: bảng chỉ còn để xem.',
                style: workspaceText(11.5),
              ),
            ] else if (!b.writer) ...[
              const SizedBox(height: 6),
              Text('Chỉ freelancer cập nhật bảng.', style: workspaceText(11.5)),
            ],
          ],
        ),
      ),
      for (final column in b.columns) ...[
        const SizedBox(height: 10),
        JobPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      '${column.name} (${column.cards.length})',
                      style: workspaceText(12.5, strong: true),
                    ),
                  ),
                  if (b.canWrite)
                    IconButton(
                      tooltip: 'Thêm thẻ vào ${column.name}',
                      icon: const Icon(Icons.add_rounded, size: 20),
                      onPressed: _busy ? null : () => _addCard(column),
                    ),
                ],
              ),
              if (column.cards.isEmpty)
                Text('Chưa có thẻ.', style: workspaceText(11)),
              for (final card in column.cards)
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: Text(card.title, style: workspaceText(12)),
                  subtitle: Text(
                    [
                      if (card.dueDate case final d?) 'Hạn ${dmy(d)}',
                      if (card.checklistTotal > 0)
                        'Checklist ${card.checklistDone}/${card.checklistTotal}',
                    ].join(' · '),
                    style: workspaceText(10.5),
                  ),
                  trailing: !b.canWrite
                      ? null
                      : PopupMenuButton<String>(
                          tooltip: 'Thao tác với ${card.title}',
                          enabled: !_busy,
                          onSelected: (target) => target == 'archive'
                              ? _write((r) => r.archiveCard(_id, card.id))
                              : _write((r) => r.moveCard(_id, card.id, target)),
                          itemBuilder: (_) => [
                            for (final c in b.columns)
                              if (c.id != column.id)
                                PopupMenuItem(
                                  value: c.id,
                                  child: Text('Chuyển sang ${c.name}'),
                                ),
                            const PopupMenuItem(
                              value: 'archive',
                              child: Text('Lưu trữ thẻ'),
                            ),
                          ],
                        ),
                ),
            ],
          ),
        ),
      ],
    ],
  );
}
