import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/router/route_names.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/job_workspace_preview.dart';
import 'widgets/job_workspace_ui.dart';
import 'widgets/jobs_ui.dart';

class ManageJobsScreen extends StatefulWidget {
  const ManageJobsScreen(
      {super.key, required this.workspace, required this.inbox});
  final JobWorkspacePreview workspace;
  final InboxPreview inbox;

  @override
  State<ManageJobsScreen> createState() => _ManageJobsScreenState();
}

class _ManageJobsScreenState extends State<ManageJobsScreen> {
  ManagedJobStatus _status = ManagedJobStatus.open;
  String? _focusedJob;
  bool _shortestFirst = false;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.workspace,
        builder: (context, _) {
          final jobs = widget.workspace.withStatus(_status).toList();
          final entry =
              jobs.where((job) => job.id == _focusedJob).firstOrNull ??
                  jobs.firstOrNull;
          final selected = entry?.selected;
          final open = _status == ManagedJobStatus.open;
          final proposals = entry?.proposals.toList() ?? [];
          if (_shortestFirst) {
            proposals.sort((a, b) => a.days.compareTo(b.days));
          }

          return JobWorkspaceFrame(
            inbox: widget.inbox,
            title: 'Quản lý Job đã đăng',
            subtitle: 'Theo dõi và chọn freelancer phù hợp cho job của bạn',
            footer: open && selected != null
                ? Row(children: [
                    Expanded(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Đã chọn 1 freelancer',
                              style: workspaceText(context, 10)),
                          Text(selected.name,
                              style: workspaceText(context, 12, strong: true)),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: JobAction(
                        label: 'Tạo escrow',
                        icon: Icons.lock_outline_rounded,
                        onPressed: () => _showEscrow(selected),
                      ),
                    ),
                  ])
                : null,
            children: [
              WorkspaceTabs(
                labels: [
                  for (final status in ManagedJobStatus.values)
                    '${status.label} (${widget.workspace.withStatus(status).length})',
                ],
                selected: _status.index,
                onSelected: (index) => setState(() {
                  _status = ManagedJobStatus.values[index];
                  _focusedJob = null;
                }),
              ),
              const SizedBox(height: 10),
              if (entry == null)
                const JobPanel(child: Text('Chưa có job ở trạng thái này.'))
              else ...[
                if (jobs.length > 1) ...[
                  DropdownButtonFormField<String>(
                    key: ValueKey(entry.id),
                    initialValue: entry.id,
                    isExpanded: true,
                    decoration: JobsStyle.input(context),
                    items: [
                      for (final job in jobs)
                        DropdownMenuItem(
                          value: job.id,
                          child: Text(job.job.title,
                              overflow: TextOverflow.ellipsis),
                        ),
                    ],
                    onChanged: (id) => setState(() => _focusedJob = id),
                  ),
                  const SizedBox(height: 8),
                ],
                ManagedJobSummary(
                  entry,
                  action: IconButton(
                    tooltip: 'Quản lý trạng thái',
                    onPressed: () => _openStatus(entry),
                    icon: const Icon(Icons.more_horiz_rounded,
                        color: JobsStyle.ink, size: 20),
                  ),
                  metrics: open ? _ProposalMetrics(entry) : null,
                ),
                const SizedBox(height: 6),
                if (open) ...[
                  Padding(
                    padding: const EdgeInsets.only(left: 8, right: 4),
                    child: Row(children: [
                      Expanded(
                        child: Text('Danh sách proposal (${proposals.length})',
                            style: workspaceText(context, 14, strong: true)),
                      ),
                      PopupMenuButton<bool>(
                        tooltip: 'Sắp xếp proposal',
                        onSelected: (value) =>
                            setState(() => _shortestFirst = value),
                        itemBuilder: (_) => const [
                          PopupMenuItem(value: false, child: Text('Mới nhất')),
                          PopupMenuItem(
                              value: true, child: Text('Thời gian ngắn nhất')),
                        ],
                        child: Container(
                          constraints: const BoxConstraints(
                              minHeight: 44, maxWidth: 116),
                          padding: const EdgeInsets.symmetric(horizontal: 8),
                          child: Row(mainAxisSize: MainAxisSize.min, children: [
                            Flexible(
                              child: Text(
                                  _shortestFirst ? 'Thời gian' : 'Mới nhất',
                                  style:
                                      workspaceText(context, 11, strong: true)),
                            ),
                            const Icon(Icons.expand_more, size: 17),
                          ]),
                        ),
                      ),
                    ]),
                  ),
                  if (proposals.isEmpty)
                    const JobPanel(child: Text('Job chưa có proposal.')),
                  for (final proposal in proposals)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 7),
                      child: _ProposalCard(
                        proposal: proposal,
                        selected: selected == proposal,
                        decision: entry.decision(proposal),
                        onSelect: () =>
                            widget.workspace.select(entry, proposal),
                        onDecision: (status) =>
                            widget.workspace.decide(entry, proposal, status),
                      ),
                    ),
                ],
              ],
            ],
          );
        },
      );

  Future<void> _openStatus(ManagedJob entry) async {
    await context.push(RouteNames.jobStatusPath(entry.id));
    if (!mounted) return;
    if (widget.workspace.find(entry.id) != null && _status != entry.status) {
      setState(() {
        _status = entry.status;
        _focusedJob = entry.id;
      });
    }
  }

  Future<void> _showEscrow(PreviewProposal proposal) => showDialog<void>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text('Xem trước Smart Escrow'),
          content: Text('${proposal.name} · ${proposal.price}\n'
              'Đây là thông tin mẫu để xem trước bước chuẩn bị escrow.'),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext),
              child: const Text('Đã hiểu'),
            ),
          ],
        ),
      );
}

class _ProposalMetrics extends StatelessWidget {
  const _ProposalMetrics(this.entry);
  final ManagedJob entry;

  @override
  Widget build(BuildContext context) {
    final days = entry.daysRemaining;
    final stats = [
      ('${entry.proposals.length}', 'Proposal'),
      ('${entry.viewedProposals}', 'Đã xem'),
      ('${entry.acceptedCount}', 'Đã chọn'),
      (days == null ? '—' : '$days ngày', 'Còn lại'),
    ];
    return DecoratedBox(
      decoration: BoxDecoration(
        color: AppColors.surfaceSecondary,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 2),
        child: Row(
          children: [
            for (final (value, label) in stats)
              Expanded(
                child: Column(
                  children: [
                    Text(value,
                        textAlign: TextAlign.center,
                        style: workspaceText(context, 12, strong: true)),
                    Text(label,
                        textAlign: TextAlign.center,
                        style: workspaceText(context, 10)),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _ProposalCard extends StatelessWidget {
  const _ProposalCard({
    required this.proposal,
    required this.selected,
    required this.decision,
    required this.onSelect,
    required this.onDecision,
  });
  final PreviewProposal proposal;
  final bool selected;
  final ProposalStatus decision;
  final VoidCallback onSelect;
  final ValueChanged<ProposalStatus> onDecision;

  @override
  Widget build(BuildContext context) => JobPanel(
        padding: 8,
        highlighted: selected,
        color: selected ? JobsStyle.tint : null,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Semantics(
              label: 'Chọn ${proposal.name}',
              child: Checkbox(
                value: selected,
                onChanged: decision == ProposalStatus.declined
                    ? null
                    : (_) => onSelect(),
              ),
            ),
            JobAvatar(proposal.avatar, size: 43),
            const SizedBox(width: 8),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(proposal.name,
                              style: workspaceText(context, 12, strong: true)),
                          WorkspaceMeta(Icons.star_rounded,
                              '${proposal.rating} (${proposal.reviews} đánh giá)',
                              size: 10),
                        ],
                      ),
                    ),
                    const SizedBox(width: 5),
                    Flexible(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(proposal.price,
                              textAlign: TextAlign.end,
                              style: workspaceText(context, 12, strong: true)),
                          WorkspaceMeta(Icons.schedule, '${proposal.days} ngày',
                              size: 10),
                        ],
                      ),
                    ),
                  ]),
                  const SizedBox(height: 4),
                  JobTags(labels: proposal.skills, dense: true),
                  const SizedBox(height: 4),
                  Text(proposal.intro,
                      style: workspaceText(context, 10),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis),
                  if (decision == ProposalStatus.pending)
                    Row(children: [
                      Expanded(
                        child: JobAction(
                            label: 'Từ chối',
                            outlined: true,
                            compact: true,
                            onPressed: () =>
                                onDecision(ProposalStatus.declined)),
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: JobAction(
                            label: 'Chấp nhận',
                            compact: true,
                            onPressed: () =>
                                onDecision(ProposalStatus.accepted)),
                      ),
                    ])
                  else
                    Wrap(
                      spacing: 6,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        WorkspaceBadge(decision == ProposalStatus.accepted
                            ? 'Đã chấp nhận'
                            : 'Đã từ chối'),
                        TextButton(
                          onPressed: () => onDecision(ProposalStatus.pending),
                          child: const Text('Hoàn tác'),
                        ),
                      ],
                    ),
                ],
              ),
            ),
          ],
        ),
      );
}
