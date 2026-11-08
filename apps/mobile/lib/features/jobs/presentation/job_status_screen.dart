import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/router/route_names.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/job_workspace_preview.dart';
import 'widgets/job_workspace_ui.dart';
import 'widgets/jobs_ui.dart';

class JobStatusScreen extends StatefulWidget {
  const JobStatusScreen({
    super.key,
    required this.workspace,
    required this.entry,
    required this.inbox,
  });
  final JobWorkspacePreview workspace;
  final ManagedJob entry;
  final InboxPreview inbox;

  @override
  State<JobStatusScreen> createState() => _JobStatusScreenState();
}

class _JobStatusScreenState extends State<JobStatusScreen> {
  int _tab = 0;
  ManagedJob get _entry => widget.entry;
  bool get _closed => _entry.status == ManagedJobStatus.closed;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.workspace,
        builder: (context, _) => JobWorkspaceFrame(
          inbox: widget.inbox,
          title: 'Quản lý trạng thái Job',
          backFallback: RouteNames.jobManage,
          children: [
            ManagedJobSummary(_entry),
            const SizedBox(height: 8),
            WorkspaceTabs(
              labels: [
                'Tổng quan',
                'Proposal (${_entry.proposals.length})',
                'Thanh toán',
                'Lịch sử',
              ],
              selected: _tab,
              onSelected: (index) => setState(() => _tab = index),
            ),
            const SizedBox(height: 12),
            switch (_tab) {
              1 => JobPanel(
                  child: _entry.proposals.isEmpty
                      ? const Text('Job chưa có proposal.')
                      : Column(children: [
                          for (final proposal in _entry.proposals)
                            ListTile(
                              contentPadding: EdgeInsets.zero,
                              leading: JobAvatar(proposal.avatar, size: 36),
                              title: Text(proposal.name),
                              subtitle: Text(
                                  '${proposal.price} · ${switch (_entry.decision(proposal)) {
                                ProposalStatus.accepted => 'Đã chấp nhận',
                                ProposalStatus.declined => 'Đã từ chối',
                                ProposalStatus.pending => 'Chờ phản hồi',
                              }}'),
                            ),
                        ]),
                ),
              2 => const JobPanel(
                  child: Text('Chưa có khoản thanh toán trong bản xem trước.')),
              3 => JobPanel(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      WorkspaceMeta(Icons.event_outlined,
                          '${workspaceDate(_entry.postedAt)} · Đăng job'),
                      if (_entry.closedAt case final date?)
                        Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: WorkspaceMeta(Icons.event_available_outlined,
                              '${workspaceDate(date)} · Đóng job · ${_entry.closeReason}'),
                        ),
                    ],
                  ),
                ),
              _ => _Overview(entry: _entry),
            },
            const SizedBox(height: 12),
            Padding(
              padding: const EdgeInsets.fromLTRB(4, 0, 4, 5),
              child: Text('Quản lý job',
                  style: workspaceText(context, 14, strong: true)),
            ),
            _StatusAction(
              icon: Icons.lock_outline_rounded,
              title: 'Đóng job',
              description: 'Ngừng nhận proposal mới và chuyển job vào archive.',
              onTap: _closed ? null : _confirmClose,
            ),
            const SizedBox(height: 5),
            _StatusAction(
              icon: Icons.delete_outline_rounded,
              title: 'Xóa job',
              description:
                  'Gỡ job khỏi danh sách. Bạn sẽ cần xác nhận thao tác này.',
              onTap: _confirmDelete,
            ),
          ],
        ),
      );

  Future<void> _confirmClose() async {
    final form = GlobalKey<FormState>();
    String reason = '';
    final result = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        scrollable: true,
        title: const Text('Đóng job'),
        content: Form(
          key: form,
          child: TextFormField(
            key: const Key('close-job-reason'),
            maxLength: 200,
            decoration: const InputDecoration(labelText: 'Lý do đóng job'),
            validator: (value) => value == null || value.trim().isEmpty
                ? 'Nhập lý do đóng job.'
                : null,
            onSaved: (value) => reason = value!.trim(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () {
              if (!form.currentState!.validate()) return;
              form.currentState!.save();
              Navigator.pop(dialogContext, reason);
            },
            child: const Text('Xác nhận đóng'),
          ),
        ],
      ),
    );
    if (!mounted || result == null) return;
    setState(() => _tab = 0);
    widget.workspace.close(_entry, result);
  }

  Future<void> _confirmDelete() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        scrollable: true,
        title: const Text('Xóa job'),
        content: Text('Xóa “${_entry.job.title}” khỏi danh sách xem trước?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: const Text('Hủy'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.error),
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Xác nhận xóa'),
          ),
        ],
      ),
    );
    if (!mounted || confirmed != true) return;
    widget.workspace.delete(_entry);
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(RouteNames.jobManage);
    }
  }
}

class _Overview extends StatelessWidget {
  const _Overview({required this.entry});
  final ManagedJob entry;

  @override
  Widget build(BuildContext context) {
    final date = entry.closedAt;
    final closed = date != null;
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
          Text(closed ? 'Job đã được đóng' : entry.status.label,
              textAlign: TextAlign.center,
              style: JobsStyle.text(context, 16,
                  color: closed ? const Color(0xFF08734B) : JobsStyle.ink,
                  weight: FontWeight.w800)),
          const SizedBox(height: 5),
          Text(
            closed
                ? 'Job đã dừng nhận proposal và được lưu vào archive của bạn.'
                : 'Bạn có thể quản lý proposal và theo dõi lịch sử của job tại đây.',
            textAlign: TextAlign.center,
            style: workspaceText(context, 12),
          ),
          if (date != null) ...[
            const SizedBox(height: 12),
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(
                  child: _ArchiveTile(
                icon: Icons.calendar_today_outlined,
                label: 'Ngày đóng',
                value: workspaceDate(date),
                note: MaterialLocalizations.of(context).formatTimeOfDay(
                    TimeOfDay.fromDateTime(date),
                    alwaysUse24HourFormat: true),
              )),
              const SizedBox(width: 6),
              const Expanded(
                  child: _ArchiveTile(
                icon: Icons.description_outlined,
                label: 'Đã lưu vào',
                value: 'Archive',
                note: 'Có thể xem lại bất kỳ lúc nào',
              )),
            ]),
            const SizedBox(height: 8),
            DecoratedBox(
              decoration: BoxDecoration(
                color: JobsStyle.tint,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Padding(
                padding: const EdgeInsets.all(9),
                child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Icon(Icons.info_outline_rounded,
                          color: JobsStyle.blue, size: 17),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Bạn có thể xem lại danh sách proposal và lý do đóng trong lịch sử của bản xem trước.',
                          style: workspaceText(context, 11),
                        ),
                      ),
                    ]),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _ArchiveTile extends StatelessWidget {
  const _ArchiveTile(
      {required this.icon,
      required this.label,
      required this.value,
      required this.note});
  final IconData icon;
  final String label, value, note;

  @override
  Widget build(BuildContext context) => JobPanel(
        padding: 7,
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, color: JobsStyle.blue, size: 18),
          const SizedBox(width: 6),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: workspaceText(context, 10)),
                Text(value, style: workspaceText(context, 12, strong: true)),
                Text(note, style: workspaceText(context, 9.5)),
              ],
            ),
          ),
        ]),
      );
}

class _StatusAction extends StatelessWidget {
  const _StatusAction(
      {required this.icon,
      required this.title,
      required this.description,
      required this.onTap});
  final IconData icon;
  final String title, description;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => JobPanel(
        padding: 0,
        child: ListTile(
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          onTap: onTap,
          contentPadding:
              const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
          leading: Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(
              color: AppColors.error.withValues(alpha: .10),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(icon, color: AppColors.error, size: 21),
          ),
          title: Text(title, style: workspaceText(context, 13, strong: true)),
          subtitle: Text(description, style: workspaceText(context, 11)),
          trailing: onTap == null
              ? const WorkspaceBadge('Đã đóng')
              : const Icon(Icons.chevron_right_rounded, size: 19),
        ),
      );
}
