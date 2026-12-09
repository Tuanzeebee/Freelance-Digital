import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/async_view.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/job_draft.dart';
import '../data/job_models.dart';
import '../providers/jobs_providers.dart';
import 'manage_jobs_screen.dart' show ProposalCard, cardName;
import 'widgets/job_workspace_ui.dart';
import 'widgets/jobs_ui.dart';
import '../../../core/config/app_prefs.dart';

/// The date a reopened job starts from (web `reopenDeadline`): its own
/// deadline while still ahead and within 365 days, else today + its duration.
String reopenDeadline(Job job, DateTime now) {
  final today = vnToday(now);
  final own = DateTime.tryParse(job.deadline);
  final within = today.add(const Duration(days: JobLimits.maxDays));
  final due = own != null && own.isAfter(today) && !own.isAfter(within)
      ? own
      : today.add(Duration(days: job.durationDays.clamp(1, JobLimits.maxDays)));
  return '${_two(due.day)}/${_two(due.month)}/${due.year}';
}

String _two(int n) => n.toString().padLeft(2, '0');

/// One of my jobs: overview, proposals, invitations sent (owner decision
/// 13/11, in place of "Thanh toán"), edit history; edit, close, reopen,
/// delete (T6).
class JobStatusScreen extends ConsumerStatefulWidget {
  const JobStatusScreen({super.key, required this.jobId, required this.inbox});
  final String jobId;
  final InboxPreview inbox;

  @override
  ConsumerState<JobStatusScreen> createState() => _JobStatusScreenState();
}

class _JobStatusScreenState extends ConsumerState<JobStatusScreen> {
  int _tab = 0;
  bool _busy = false;

  String get _id => widget.jobId;

  void _say(String text) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));

  void _refresh() => ref
    ..invalidate(jobViewProvider(_id))
    ..invalidate(myJobsProvider)
    ..invalidate(jobStatsProvider);

  @override
  Widget build(BuildContext context) {
    final view = ref.watch(jobViewProvider(_id));
    final proposals =
        ref.watch(jobProposalsProvider(_id)).value ?? const <Proposal>[];
    final invitations =
        ref.watch(jobInvitationsProvider(_id)).value ?? const <Invitation>[];
    final ids = {
      for (final p in proposals) p.freelancerId,
      for (final i in invitations) i.freelancerId,
    }.toList()..sort();
    final cards =
        ref.watch(profileCardsProvider(ids.join(','))).value ??
        const <String, ProfileCard>{};
    return JobWorkspaceFrame(
      inbox: widget.inbox,
      title: tr('Quản lý trạng thái Job', 'Manage job status'),
      backFallback: RouteNames.jobManage,
      children: [
        AsyncView(
          value: view,
          onRetry: () => ref.invalidate(jobViewProvider(_id)),
          data: (v) {
            final job = v.job;
            final closed = job.status == JobStatus.closed;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ManagedJobSummary(v),
                const SizedBox(height: 8),
                WorkspaceTabs(
                  labels: [
                    tr('Tổng quan', 'Overview'),
                    'Proposal (${proposals.length})',
                    tr(
                      'Lời mời (${invitations.length})',
                      'Invitations (${invitations.length})',
                    ),
                    tr('Lịch sử', 'History'),
                  ],
                  selected: _tab,
                  onSelected: (index) => setState(() => _tab = index),
                ),
                const SizedBox(height: 12),
                switch (_tab) {
                  1 => JobPanel(
                    child: proposals.isEmpty
                        ? Text(
                            tr(
                              'Job chưa có proposal.',
                              'This job has no proposals yet.',
                            ),
                          )
                        : Column(
                            children: [
                              for (final p in proposals)
                                Padding(
                                  padding: const EdgeInsets.only(bottom: 6),
                                  child: ProposalCard(
                                    proposal: p,
                                    card: cards[p.freelancerId],
                                  ),
                                ),
                            ],
                          ),
                  ),
                  2 => JobPanel(
                    child: invitations.isEmpty
                        ? Text(
                            tr(
                              'Bạn chưa mời freelancer nào.',
                              'You have not invited any freelancers yet.',
                            ),
                          )
                        : Column(
                            children: [
                              for (final i in invitations)
                                ListTile(
                                  contentPadding: EdgeInsets.zero,
                                  title: Text(
                                    cardName(
                                      cards[i.freelancerId],
                                      i.freelancerId,
                                    ),
                                  ),
                                  subtitle: i.createdAt == null
                                      ? null
                                      : Text(
                                          tr(
                                            'Mời ${workspaceDate(i.createdAt!.toLocal())}',
                                            'Invited ${workspaceDate(i.createdAt!.toLocal())}',
                                          ),
                                        ),
                                  trailing: WorkspaceBadge(
                                    invitationLabels[i.status] ?? i.status,
                                    neutral: i.status == 'declined',
                                  ),
                                ),
                            ],
                          ),
                  ),
                  3 => _History(job: job),
                  _ => _Overview(job: job),
                },
                const SizedBox(height: 12),
                Padding(
                  padding: const EdgeInsets.fromLTRB(4, 0, 4, 5),
                  child: Text(
                    tr('Quản lý job', 'Manage job'),
                    style: workspaceText(14, strong: true),
                  ),
                ),
                if (!closed) ...[
                  _StatusAction(
                    icon: Icons.edit_outlined,
                    title: job.status == JobStatus.draft
                        ? tr('Sửa và đăng job', 'Edit and post job')
                        : tr('Sửa job', 'Edit job'),
                    description: job.status == JobStatus.draft
                        ? tr(
                            'Hoàn tất thông tin rồi đăng để nhận proposal.',
                            'Complete the details, then post to get proposals.',
                          )
                        : tr(
                            'Người đã ứng tuyển được báo và xác nhận lại khi bạn sửa mục quan trọng.',
                            'Applicants are notified and reconfirm when you change key fields.',
                          ),
                    tone: JobsStyle.blue,
                    onTap: () => context.push(RouteNames.jobEditPath(_id)),
                  ),
                  const SizedBox(height: 5),
                ],
                if (job.status == JobStatus.open) ...[
                  _StatusAction(
                    icon: Icons.lock_outline_rounded,
                    title: tr('Đóng job', 'Close job'),
                    description: tr(
                      'Ngừng nhận proposal mới. Người đã ứng tuyển được báo.',
                      'Stop taking new proposals. Applicants are notified.',
                    ),
                    onTap: _busy ? null : _confirmClose,
                  ),
                  const SizedBox(height: 5),
                ],
                if (job.hired) ...[
                  _StatusAction(
                    icon: Icons.lock_open_rounded,
                    title: tr('Mở lại job', 'Reopen job'),
                    description: tr(
                      'Khi hợp đồng của job bị chấm dứt, mở lại để tuyển người khác.',
                      'When the job\'s contract is terminated, reopen it to hire someone else.',
                    ),
                    tone: JobsStyle.blue,
                    onTap: _busy ? null : () => _confirmReopen(job),
                  ),
                  const SizedBox(height: 5),
                ],
                _StatusAction(
                  icon: Icons.delete_outline_rounded,
                  title: tr('Xóa job', 'Delete job'),
                  description: tr(
                    'Gỡ job khỏi danh sách. Bạn sẽ cần xác nhận thao tác này.',
                    'Remove the job from the list. You will need to confirm this.',
                  ),
                  onTap: _busy ? null : () => _confirmDelete(job),
                ),
              ],
            );
          },
        ),
      ],
    );
  }

  Future<void> _run(Future<void> Function() action, String done) async {
    setState(() => _busy = true);
    try {
      await action();
      _refresh();
      if (mounted) _say(done);
    } catch (e) {
      if (mounted) _say(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _confirmClose() async {
    final form = GlobalKey<FormState>();
    String reason = '';
    final result = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        scrollable: true,
        title: Text(tr('Đóng job', 'Close job')),
        content: Form(
          key: form,
          child: TextFormField(
            key: const Key('close-job-reason'),
            maxLength: 200,
            decoration: InputDecoration(
              labelText: tr('Lý do đóng job', 'Reason for closing'),
            ),
            validator: (value) => value == null || value.trim().isEmpty
                ? tr(
                    'Nhập lý do đóng job.',
                    'Enter a reason for closing the job.',
                  )
                : null,
            onSaved: (value) => reason = value!.trim(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: Text(tr('Hủy', 'Cancel')),
          ),
          FilledButton(
            onPressed: () {
              if (!form.currentState!.validate()) return;
              form.currentState!.save();
              Navigator.pop(dialogContext, reason);
            },
            child: Text(tr('Xác nhận đóng', 'Close job')),
          ),
        ],
      ),
    );
    if (!mounted || result == null) return;
    setState(() => _tab = 0);
    await _run(
      () => ref.read(jobsRepositoryProvider).close(_id, result),
      tr('Đã đóng job.', 'Job closed.'),
    );
  }

  Future<void> _confirmReopen(Job job) async {
    final controller = TextEditingController(
      text: reopenDeadline(job, DateTime.now()),
    );
    String? error;
    final due = await showDialog<String>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (_, update) => AlertDialog(
          scrollable: true,
          title: Text(tr('Mở lại job', 'Reopen job')),
          content: TextField(
            key: const Key('reopen-deadline'),
            controller: controller,
            keyboardType: TextInputType.datetime,
            inputFormatters: [
              FilteringTextInputFormatter.allow(RegExp(r'[0-9/]')),
            ],
            decoration: InputDecoration(
              labelText: tr(
                'Hạn chót mới (dd/mm/yyyy)',
                'New deadline (dd/mm/yyyy)',
              ),
              errorText: error,
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext),
              child: Text(tr('Hủy', 'Cancel')),
            ),
            FilledButton(
              onPressed: () {
                final e = JobDraft(
                  deadline: controller.text,
                ).validate(DateTime.now())['deadline'];
                if (e != null) {
                  update(() => error = e);
                  return;
                }
                final d = parseDay(controller.text)!;
                Navigator.pop(
                  dialogContext,
                  '${d.year}-${_two(d.month)}-${_two(d.day)}',
                );
              },
              child: Text(tr('Mở lại', 'Reopen')),
            ),
          ],
        ),
      ),
    );
    controller.dispose();
    if (!mounted || due == null) return;
    await _run(
      () => ref.read(jobsRepositoryProvider).reopen(_id, due),
      tr('Đã mở lại job.', 'Job reopened.'),
    );
  }

  Future<void> _confirmDelete(Job job) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        scrollable: true,
        title: Text(tr('Xóa job', 'Delete job')),
        content: Text(
          job.status == JobStatus.open
              ? tr(
                  'Xóa “${job.title}”? Job sẽ đóng và người đã ứng tuyển được báo.',
                  'Delete “${job.title}”? The job will close and applicants will be notified.',
                )
              : tr(
                  'Xóa “${job.title}” khỏi danh sách?',
                  'Remove “${job.title}” from the list?',
                ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: Text(tr('Hủy', 'Cancel')),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.error),
            onPressed: () => Navigator.pop(dialogContext, true),
            child: Text(tr('Xác nhận xóa', 'Delete')),
          ),
        ],
      ),
    );
    if (!mounted || confirmed != true) return;
    setState(() => _busy = true);
    try {
      await ref.read(jobsRepositoryProvider).delete(_id);
      ref
        ..invalidate(myJobsProvider)
        ..invalidate(jobStatsProvider);
      if (!mounted) return;
      _say(tr('Đã xóa job.', 'Job deleted.'));
      if (context.canPop()) {
        context.pop();
      } else {
        context.go(RouteNames.jobManage);
      }
    } catch (e) {
      if (mounted) {
        _say(errorText(e));
        setState(() => _busy = false);
      }
    }
  }
}

class _History extends ConsumerWidget {
  const _History({required this.job});
  final Job job;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final revisions = ref.watch(jobRevisionsProvider(job.id));
    return JobPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (job.createdAt != null)
            WorkspaceMeta(
              Icons.edit_note_rounded,
              tr(
                '${workspaceDate(job.createdAt!.toLocal())} · Tạo job',
                '${workspaceDate(job.createdAt!.toLocal())} · Job created',
              ),
            ),
          if (job.publishedAt != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: WorkspaceMeta(
                Icons.event_outlined,
                tr(
                  '${workspaceDate(job.publishedAt!.toLocal())} · Đăng job',
                  '${workspaceDate(job.publishedAt!.toLocal())} · Job posted',
                ),
              ),
            ),
          AsyncView(
            value: revisions,
            onRetry: () => ref.invalidate(jobRevisionsProvider(job.id)),
            data: (list) => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (final r in list)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: WorkspaceMeta(
                      r.important
                          ? Icons.priority_high_rounded
                          : Icons.history_rounded,
                      '${r.createdAt == null ? '—' : workspaceDate(r.createdAt!.toLocal())} · ${tr('Lần sửa', 'Edit')} ${r.revision}: ${{for (final f in r.changed.keys) jobFieldLabels[f] ?? f}.join(', ')}',
                    ),
                  ),
              ],
            ),
          ),
          if (job.closedAt case final date?)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: WorkspaceMeta(
                Icons.event_available_outlined,
                tr(
                  '${workspaceDate(date.toLocal())} · Đóng job · ${_reason(job)}',
                  '${workspaceDate(date.toLocal())} · Job closed · ${_reason(job)}',
                ),
              ),
            ),
        ],
      ),
    );
  }
}

String _reason(Job job) => job.hired
    ? tr('Đã ký hợp đồng', 'Contract signed')
    : job.closeReason.isEmpty
    ? tr('Không có lý do', 'No reason given')
    : job.closeReason;

class _Overview extends StatelessWidget {
  const _Overview({required this.job});
  final Job job;

  @override
  Widget build(BuildContext context) {
    final date = job.closedAt;
    final closed = job.status == JobStatus.closed;
    return JobPanel(
      child: Column(
        children: [
          const SizedBox(height: 5),
          CircleAvatar(
            radius: 17,
            backgroundColor: closed ? AppColors.success : JobsStyle.tint,
            foregroundColor: closed ? Colors.white : JobsStyle.blue,
            child: Icon(closed ? Icons.check : Icons.work_outline, size: 20),
          ),
          const SizedBox(height: 10),
          Text(
            closed
                ? (job.hired
                      ? tr('Đã tuyển được freelancer', 'Freelancer hired')
                      : tr('Job đã được đóng', 'The job is closed'))
                : job.status == JobStatus.draft
                ? tr('Job đang là bản nháp', 'The job is a draft')
                : tr('Đang nhận proposal', 'Taking proposals'),
            textAlign: TextAlign.center,
            style: JobsStyle.text(
              16,
              color: closed ? const Color(0xFF08734B) : JobsStyle.ink,
              weight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 5),
          Text(
            closed
                ? tr(
                    'Job đã dừng nhận proposal. Bạn vẫn xem được proposal và lịch sử.',
                    'The job no longer takes proposals. You can still see proposals and history.',
                  )
                : job.status == JobStatus.draft
                ? tr(
                    'Freelancer chưa thấy job này cho tới khi bạn đăng.',
                    'Freelancers do not see this job until you post it.',
                  )
                : tr(
                    'Bạn có thể quản lý proposal và theo dõi lịch sử của job tại đây.',
                    'Manage proposals and follow the job\'s history here.',
                  ),
            textAlign: TextAlign.center,
            style: workspaceText(12),
          ),
          if (date != null) ...[
            const SizedBox(height: 12),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: _ArchiveTile(
                    icon: Icons.calendar_today_outlined,
                    label: tr('Ngày đóng', 'Closed on'),
                    value: workspaceDate(date.toLocal()),
                    note: MaterialLocalizations.of(context).formatTimeOfDay(
                      TimeOfDay.fromDateTime(date.toLocal()),
                      alwaysUse24HourFormat: true,
                    ),
                  ),
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: _ArchiveTile(
                    icon: Icons.description_outlined,
                    label: tr('Lý do', 'Reason'),
                    value: _reason(job),
                    note: '',
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _ArchiveTile extends StatelessWidget {
  const _ArchiveTile({
    required this.icon,
    required this.label,
    required this.value,
    required this.note,
  });
  final IconData icon;
  final String label, value, note;

  @override
  Widget build(BuildContext context) => JobPanel(
    padding: 7,
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, color: JobsStyle.blue, size: 18),
        const SizedBox(width: 6),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: workspaceText(10)),
              Text(value, style: workspaceText(12, strong: true)),
              if (note.isNotEmpty) Text(note, style: workspaceText(9.5)),
            ],
          ),
        ),
      ],
    ),
  );
}

class _StatusAction extends StatelessWidget {
  const _StatusAction({
    required this.icon,
    required this.title,
    required this.description,
    required this.onTap,
    this.tone = AppColors.error,
  });
  final IconData icon;
  final String title, description;
  final VoidCallback? onTap;
  final Color tone;

  @override
  Widget build(BuildContext context) => JobPanel(
    padding: 0,
    child: ListTile(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      onTap: onTap,
      contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
      leading: Container(
        width: 42,
        height: 42,
        decoration: BoxDecoration(
          color: tone.withValues(alpha: .10),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Icon(icon, color: tone, size: 21),
      ),
      title: Text(title, style: workspaceText(13, strong: true)),
      subtitle: Text(description, style: workspaceText(11)),
      trailing: const Icon(Icons.chevron_right_rounded, size: 19),
    ),
  );
}
