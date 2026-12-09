import '../../../shared/widgets/project_limit.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/async_view.dart';
import '../../profile/presentation/widgets/profile_ui.dart';
import '../data/job_models.dart';
import '../providers/jobs_providers.dart';
import 'widgets/job_workspace_ui.dart';
import 'widgets/jobs_ui.dart';
import '../../../core/config/app_prefs.dart';

/// A freelancer's name from their card, else a short id.
String cardName(ProfileCard? card, String accountId) =>
    card?.displayName ??
    card?.username ??
    'Freelancer ${accountId.length > 6 ? accountId.substring(0, 6) : accountId}';

/// Days left until a `YYYY-MM-DD` deadline (Vietnam calendar), or null.
int? daysLeft(String deadline) {
  final d = DateTime.tryParse(deadline);
  if (d == null) return null;
  final now = DateTime.now().toUtc().add(const Duration(hours: 7));
  return DateTime.utc(
    d.year,
    d.month,
    d.day,
  ).difference(DateTime.utc(now.year, now.month, now.day)).inDays;
}

/// My posted jobs by status (X12) and the open job's proposals (X11, X13).
class ManageJobsScreen extends ConsumerStatefulWidget {
  const ManageJobsScreen({super.key});

  @override
  ConsumerState<ManageJobsScreen> createState() => _ManageJobsScreenState();
}

class _ManageJobsScreenState extends ConsumerState<ManageJobsScreen> {
  JobStatus _status = JobStatus.open;
  String? _focusedJob;
  String? _selected;
  bool _shortestFirst = false;
  bool _busy = false;

  void _say(String text) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));

  @override
  Widget build(BuildContext context) {
    final stats = ref.watch(jobStatsProvider).value;
    final page = ref.watch(myJobsProvider(_status));
    final jobs = page.value?.items ?? const <JobView>[];
    final entry =
        jobs.where((v) => v.job.id == _focusedJob).firstOrNull ??
        jobs.firstOrNull;
    final open = _status == JobStatus.open;
    final proposals = entry == null || !open
        ? const <Proposal>[]
        : ref.watch(jobProposalsProvider(entry.job.id)).value ??
              const <Proposal>[];
    final cards =
        ref
            .watch(
              profileCardsProvider(
                ([for (final p in proposals) p.freelancerId]..sort()).join(','),
              ),
            )
            .value ??
        const <String, ProfileCard>{};
    final selected = proposals
        .where(
          (p) => p.id == _selected && p.clientStatus != ClientStatus.rejected,
        )
        .firstOrNull;
    final sorted = [...proposals]
      ..sort(
        _shortestFirst
            ? (a, b) => a.days.compareTo(b.days)
            : (a, b) => (b.createdAt ?? DateTime(0)).compareTo(
                a.createdAt ?? DateTime(0),
              ),
      );
    int count(JobStatus s) =>
        switch (s) {
          JobStatus.draft => stats?.draft,
          JobStatus.open => stats?.open,
          JobStatus.closed => stats?.closed,
        } ??
        (s == _status ? jobs.length : 0);

    return JobWorkspaceFrame(
      title: tr('Quản lý Job đã đăng', 'Manage posted jobs'),
      subtitle: tr(
        'Theo dõi và chọn freelancer phù hợp cho job của bạn',
        'Follow and pick the right freelancer for your job',
      ),
      footer: open && selected != null && entry != null
          ? Row(
              children: [
                Expanded(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        tr('Đã chọn 1 freelancer', '1 freelancer selected'),
                        style: workspaceText(10),
                      ),
                      Text(
                        cardName(
                          cards[selected.freelancerId],
                          selected.freelancerId,
                        ),
                        style: workspaceText(12, strong: true),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: JobAction(
                    label: tr('Tạo hợp đồng', 'Create contract'),
                    icon: Icons.description_outlined,
                    onPressed: _busy
                        ? null
                        : () => _createContract(
                            entry.job,
                            selected,
                            cards[selected.freelancerId],
                          ),
                  ),
                ),
              ],
            )
          : null,
      children: [
        if (ref.watch(jobLimitProvider).value case final limit?)
          ProjectLimitLine(
            limit: limit,
            noun: tr('job đang mở', 'open jobs'),
            whenFull: tr(
              'Đóng một job để đăng thêm.',
              'Close a job to post more.',
            ),
          ),
        WorkspaceTabs(
          labels: [
            for (final s in JobStatus.values) '${s.label} (${count(s)})',
          ],
          selected: _status.index,
          onSelected: (index) => setState(() {
            _status = JobStatus.values[index];
            _focusedJob = null;
            _selected = null;
          }),
        ),
        const SizedBox(height: 10),
        AsyncView(
          value: page,
          onRetry: () => ref.invalidate(myJobsProvider(_status)),
          data: (_) => entry == null
              ? JobPanel(
                  child: Text(
                    tr(
                      'Chưa có job ở trạng thái này.',
                      'No jobs in this status.',
                    ),
                  ),
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (jobs.length > 1) ...[
                      DropdownButtonFormField<String>(
                        key: ValueKey(entry.job.id),
                        initialValue: entry.job.id,
                        isExpanded: true,
                        decoration: JobsStyle.input(context),
                        items: [
                          for (final v in jobs)
                            DropdownMenuItem(
                              value: v.job.id,
                              child: Text(
                                v.job.title,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                        ],
                        onChanged: (id) => setState(() {
                          _focusedJob = id;
                          _selected = null;
                        }),
                      ),
                      const SizedBox(height: 8),
                    ],
                    ManagedJobSummary(
                      entry,
                      action: IconButton(
                        tooltip: tr('Quản lý trạng thái', 'Manage status'),
                        onPressed: () => context.push(
                          RouteNames.jobStatusPath(entry.job.id),
                        ),
                        icon: Icon(
                          Icons.more_horiz_rounded,
                          color: JobsStyle.ink,
                          size: 20,
                        ),
                      ),
                      metrics: open
                          ? _ProposalMetrics(entry: entry, proposals: proposals)
                          : null,
                    ),
                    const SizedBox(height: 6),
                    if (open) ..._proposalList(entry, sorted, cards),
                    if (page.value?.nextCursor != null)
                      TextButton(
                        onPressed: () => ref
                            .read(myJobsProvider(_status).notifier)
                            .loadMore(),
                        child: Text(tr('Xem thêm job', 'More jobs')),
                      ),
                  ],
                ),
        ),
      ],
    );
  }

  List<Widget> _proposalList(
    JobView entry,
    List<Proposal> proposals,
    Map<String, ProfileCard> cards,
  ) => [
    Padding(
      padding: const EdgeInsets.only(left: 8, right: 4),
      child: Row(
        children: [
          Expanded(
            child: Text(
              tr(
                'Danh sách proposal (${proposals.length})',
                'Proposals (${proposals.length})',
              ),
              style: workspaceText(14, strong: true),
            ),
          ),
          PopupMenuButton<bool>(
            tooltip: tr('Sắp xếp proposal', 'Sort proposals'),
            onSelected: (value) => setState(() => _shortestFirst = value),
            itemBuilder: (_) => [
              PopupMenuItem(
                value: false,
                child: Text(tr('Mới nhất', 'Newest')),
              ),
              PopupMenuItem(
                value: true,
                child: Text(tr('Thời gian ngắn nhất', 'Shortest time')),
              ),
            ],
            child: Container(
              constraints: const BoxConstraints(minHeight: 44, maxWidth: 116),
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Flexible(
                    child: Text(
                      _shortestFirst
                          ? tr('Thời gian', 'Duration')
                          : tr('Mới nhất', 'Newest'),
                      style: workspaceText(11, strong: true),
                    ),
                  ),
                  const Icon(Icons.expand_more, size: 17),
                ],
              ),
            ),
          ),
        ],
      ),
    ),
    if (proposals.isEmpty)
      JobPanel(
        child: Text(
          tr('Job chưa có proposal.', 'This job has no proposals yet.'),
        ),
      ),
    for (final p in proposals)
      Padding(
        padding: const EdgeInsets.only(bottom: 7),
        child: ProposalCard(
          proposal: p,
          card: cards[p.freelancerId],
          selected: _selected == p.id,
          onSelect: () {
            final picking = _selected != p.id;
            setState(() => _selected = picking ? p.id : null);
            if (picking) _markViewed(entry.job.id, p);
          },
          onShortlist: _busy || p.clientStatus == ClientStatus.shortlisted
              ? null
              : () => _setStatus(entry.job.id, p, ClientStatus.shortlisted),
          onReject: _busy ? null : () => _reject(entry.job.id, p, cards),
        ),
      ),
  ];

  /// Opening a new proposal counts as reading it, as on web (D4). Best
  /// effort: a failure only leaves it counted as new.
  Future<void> _markViewed(String jobId, Proposal p) async {
    if (p.clientStatus != ClientStatus.newly || p.status != 'submitted') {
      return;
    }
    try {
      await ref
          .read(jobsRepositoryProvider)
          .setClientStatus(jobId, p.id, ClientStatus.viewed);
      ref
        ..invalidate(jobProposalsProvider(jobId))
        ..invalidate(jobStatsProvider);
    } catch (_) {}
  }

  Future<void> _setStatus(String jobId, Proposal p, ClientStatus s) async {
    setState(() => _busy = true);
    try {
      await ref.read(jobsRepositoryProvider).setClientStatus(jobId, p.id, s);
      ref
        ..invalidate(jobProposalsProvider(jobId))
        ..invalidate(jobStatsProvider);
      if (s == ClientStatus.rejected && _selected == p.id) _selected = null;
    } catch (e) {
      if (mounted) _say(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _reject(
    String jobId,
    Proposal p,
    Map<String, ProfileCard> cards,
  ) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(tr('Từ chối đề xuất?', 'Decline the proposal?')),
        content: Text(
          tr(
            '${cardName(cards[p.freelancerId], p.freelancerId)} sẽ được báo là không được chọn. Không hoàn tác được.',
            '${cardName(cards[p.freelancerId], p.freelancerId)} will be told they were not picked. This cannot be undone.',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog, false),
            child: Text(tr('Hủy', 'Cancel')),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.error),
            onPressed: () => Navigator.pop(dialog, true),
            child: Text(tr('Từ chối', 'Decline')),
          ),
        ],
      ),
    );
    if (ok == true && mounted) {
      await _setStatus(jobId, p, ClientStatus.rejected);
    }
  }

  /// X11: choosing a freelancer creates a contract draft (no money moves).
  Future<void> _createContract(Job job, Proposal p, ProfileCard? card) async {
    final name = cardName(card, p.freelancerId);
    final ok = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        scrollable: true,
        title: Text(tr('Tạo hợp đồng', 'Create contract')),
        content: Text(
          tr(
            'Tạo hợp đồng nháp với $name: ${formatVnd(p.priceVnd)} trong ${p.days} ngày. Bạn hoàn tất điều khoản và gửi cho freelancer ký ở mục Hợp đồng.',
            'Create a draft contract with $name: ${formatVnd(p.priceVnd)} over ${p.days} days. You complete the terms and send it to the freelancer to sign under Contracts.',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog, false),
            child: Text(tr('Hủy', 'Cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialog, true),
            child: Text(tr('Tạo hợp đồng', 'Create contract')),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _busy = true);
    try {
      final id = await ref
          .read(jobsRepositoryProvider)
          .createContract(job.id, p.id);
      if (!mounted) return;
      _say(
        tr(
          'Đã tạo hợp đồng nháp với $name.',
          'Draft contract created with $name.',
        ),
      );
      context.push(RouteNames.contractPath(id));
    } catch (e) {
      if (mounted) _say(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }
}

class _ProposalMetrics extends StatelessWidget {
  const _ProposalMetrics({required this.entry, required this.proposals});
  final JobView entry;
  final List<Proposal> proposals;

  @override
  Widget build(BuildContext context) {
    final days = daysLeft(entry.job.deadline);
    int count(bool Function(Proposal) test) => proposals.where(test).length;
    final stats = [
      ('${proposals.length}', 'Proposal'),
      (
        '${count((p) => p.clientStatus != ClientStatus.newly)}',
        tr('Đã xem', 'Viewed'),
      ),
      (
        '${count((p) => p.clientStatus == ClientStatus.shortlisted)}',
        tr('Đã chọn', 'Selected'),
      ),
      (
        days == null || days < 0 ? '—' : tr('$days ngày', '$days days'),
        tr('Còn lại', 'Left'),
      ),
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
                    Text(
                      value,
                      textAlign: TextAlign.center,
                      style: workspaceText(12, strong: true),
                    ),
                    Text(
                      label,
                      textAlign: TextAlign.center,
                      style: workspaceText(10),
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

/// One proposal on my job, with the freelancer's card (X13).
class ProposalCard extends StatelessWidget {
  const ProposalCard({
    super.key,
    required this.proposal,
    required this.card,
    this.selected = false,
    this.onSelect,
    this.onShortlist,
    this.onReject,
  });
  final Proposal proposal;
  final ProfileCard? card;
  final bool selected;
  final VoidCallback? onSelect, onShortlist, onReject;

  @override
  Widget build(BuildContext context) {
    final name = cardName(card, proposal.freelancerId);
    final rejected = proposal.clientStatus == ClientStatus.rejected;
    final shortlisted = proposal.clientStatus == ClientStatus.shortlisted;
    return JobPanel(
      padding: 8,
      highlighted: selected,
      color: selected ? JobsStyle.tint : null,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (onSelect != null)
            Semantics(
              label: tr('Chọn $name', 'Pick $name'),
              child: Checkbox(
                value: selected,
                onChanged: rejected ? null : (_) => onSelect!(),
              ),
            ),
          ProfileAvatar(image: card?.avatarUrl, name: name, size: 43),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(name, style: workspaceText(12, strong: true)),
                          if (card != null && card!.ratingCount > 0)
                            WorkspaceMeta(
                              Icons.star_rounded,
                              tr(
                                '${card!.ratingAvg.toStringAsFixed(1)} (${card!.ratingCount} đánh giá)',
                                '${card!.ratingAvg.toStringAsFixed(1)} (${card!.ratingCount} reviews)',
                              ),
                              size: 10,
                            )
                          else if (card?.headline case final h?)
                            Text(h, style: workspaceText(10)),
                        ],
                      ),
                    ),
                    const SizedBox(width: 5),
                    Flexible(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(
                            formatVnd(proposal.priceVnd),
                            textAlign: TextAlign.end,
                            style: workspaceText(12, strong: true),
                          ),
                          WorkspaceMeta(
                            Icons.schedule,
                            tr(
                              '${proposal.days} ngày',
                              '${proposal.days} days',
                            ),
                            size: 10,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                if (card != null && card!.skills.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  JobTags(labels: card!.skills.take(4).toList(), dense: true),
                ],
                const SizedBox(height: 4),
                Text(
                  proposal.coverLetter,
                  style: workspaceText(10),
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                ),
                if (rejected || shortlisted)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Align(
                      alignment: Alignment.centerLeft,
                      child: WorkspaceBadge(
                        rejected
                            ? tr('Đã từ chối', 'Declined')
                            : tr('Trong danh sách chọn', 'Shortlisted'),
                        neutral: rejected,
                      ),
                    ),
                  ),
                if (!rejected && (onReject != null || onShortlist != null))
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Row(
                      children: [
                        Expanded(
                          child: JobAction(
                            label: tr('Từ chối', 'Decline'),
                            outlined: true,
                            compact: true,
                            onPressed: onReject,
                          ),
                        ),
                        if (!shortlisted) ...[
                          const SizedBox(width: 6),
                          Expanded(
                            child: JobAction(
                              label: tr('Đưa vào danh sách chọn', 'Shortlist'),
                              compact: true,
                              onPressed: onShortlist,
                            ),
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
    );
  }
}
