import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/async_view.dart';
import '../../jobs/presentation/widgets/job_workspace_ui.dart';
import '../../jobs/presentation/widgets/jobs_ui.dart';
import '../data/contract_models.dart';
import '../data/contract_rules.dart';
import '../data/contracts_repository.dart';
import '../providers/contracts_providers.dart';
import 'contracts_screen.dart';
import 'widgets/contract_sheets.dart';
import '../../../core/config/app_prefs.dart';

/// One contract (T7): its terms, parties and text; signing, sending,
/// declining and cancelling; once signed, progress, deliveries and
/// termination. What each side may do follows job-service.
class ContractDetailScreen extends ConsumerStatefulWidget {
  const ContractDetailScreen({super.key, required this.contractId});
  final String contractId;

  @override
  ConsumerState<ContractDetailScreen> createState() =>
      _ContractDetailScreenState();
}

class _ContractDetailScreenState extends ConsumerState<ContractDetailScreen> {
  bool _busy = false;

  ContractDetail get _detail =>
      ref.read(contractDetailProvider(widget.contractId).notifier);

  void _say(String m) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(m)));

  Future<void> _run(
    Future<ContractView> Function(ContractsRepository r) write,
    String done,
  ) async {
    setState(() => _busy = true);
    try {
      await _detail.run(write);
      if (mounted) _say(done);
    } catch (e) {
      if (mounted) _say(contractErrorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<bool> _confirm(String title, String body, String action) async =>
      await showDialog<bool>(
        context: context,
        builder: (dialog) => AlertDialog(
          title: Text(title),
          content: Text(body),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialog, false),
              child: Text(tr('Huỷ', 'Cancel')),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(dialog, true),
              child: Text(action),
            ),
          ],
        ),
      ) ??
      false;

  String get _id => widget.contractId;

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(contractDetailProvider(_id));
    return JobWorkspaceFrame(
      title: tr('Chi tiết hợp đồng', 'Contract details'),
      backFallback: RouteNames.jobContracts,
      children: [
        AsyncView(
          value: value,
          onRetry: () => ref.invalidate(contractDetailProvider(_id)),
          data: (v) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: _sections(v),
          ),
        ),
      ],
    );
  }

  List<Widget> _sections(ContractView v) {
    const gap = SizedBox(height: 10);
    return [
      _header(v),
      gap,
      ..._actions(v).map(
        (w) => Padding(padding: const EdgeInsets.only(bottom: 10), child: w),
      ),
      if (v.termination case final t?) ...[_termination(v, t), gap],
      if (v.progress case final p?) ...[_progress(v, p), gap],
      _milestones(v),
      gap,
      if (v.deliveries != null) ...[
        JobAction(
          label: tr('Bảng task', 'Task board'),
          outlined: true,
          icon: Icons.view_kanban_outlined,
          onPressed: () => context.push(RouteNames.contractBoardPath(_id)),
        ),
        gap,
      ],
      _terms(v),
      gap,
      _parties(v),
      gap,
      JobAction(
        label: tr('Xem văn bản hợp đồng', 'View contract text'),
        outlined: true,
        icon: Icons.description_outlined,
        onPressed: () => Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => _ContractText(v.jobTitle, v.docText),
          ),
        ),
      ),
    ];
  }

  Widget _header(ContractView v) => JobPanel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Text(
                v.jobTitle.isEmpty ? tr('Hợp đồng', 'Contract') : v.jobTitle,
                style: workspaceText(15, strong: true),
              ),
            ),
            ContractStatusBadge(v.contract.status),
          ],
        ),
        const SizedBox(height: 6),
        Wrap(
          spacing: 10,
          runSpacing: 4,
          children: [
            WorkspaceMeta(
              Icons.history_rounded,
              tr(
                'Phiên bản ${v.contract.version}',
                'Version ${v.contract.version}',
              ),
            ),
            WorkspaceMeta(Icons.payments_outlined, formatVnd(v.totalVnd)),
            if (v.myRole case final r?)
              WorkspaceMeta(
                Icons.person_outline,
                tr('Bạn là ${r.label}', 'You are the ${r.label}'),
              ),
          ],
        ),
        if (v.contract.declineReason.isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(
            tr(
              'Lý do từ chối: ${v.contract.declineReason}',
              'Reason for declining: ${v.contract.declineReason}',
            ),
            style: workspaceText(11.5),
          ),
        ],
        if (v.contract.cancelReason.isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(
            tr(
              'Lý do huỷ: ${v.contract.cancelReason}',
              'Reason for cancelling: ${v.contract.cancelReason}',
            ),
            style: workspaceText(11.5),
          ),
        ],
        const SizedBox(height: 8),
        for (final n in contractNotices)
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: WorkspaceMeta(Icons.info_outline_rounded, n, size: 10.5),
          ),
      ],
    ),
  );

  List<Widget> _actions(ContractView v) {
    final me = v.myRole;
    if (me == null) return const [];
    final status = v.contract.status;
    final client = me == PartyRole.client;
    final party = JobAction(
      label: v.mine?.complete == true
          ? tr('Sửa thông tin pháp lý', 'Edit legal details')
          : tr('Nhập thông tin pháp lý', 'Enter legal details'),
      outlined: true,
      onPressed: _busy
          ? null
          : () async {
              final p = await askParty(context, v.mine);
              if (p == null) return;
              await _run(
                (r) => r.setParty(
                  _id,
                  p.$1,
                  p.$2,
                  background: v.mine?.background ?? const [],
                ),
                tr('Đã lưu thông tin pháp lý.', 'Legal details saved.'),
              );
            },
    );
    final editTerms = JobAction(
      label: tr('Sửa điều khoản', 'Edit terms'),
      outlined: true,
      onPressed: _busy
          ? null
          : () => context.push(RouteNames.contractTermsPath(_id)),
    );
    final cancel = JobAction(
      label: tr('Huỷ hợp đồng', 'Cancel contract'),
      outlined: true,
      onPressed: _busy
          ? null
          : () async {
              final reason = await askReason(
                context,
                title: tr('Huỷ hợp đồng', 'Cancel contract'),
                hint: tr('Lý do huỷ', 'Reason for cancelling'),
                action: tr('Huỷ hợp đồng', 'Cancel contract'),
              );
              if (reason == null) return;
              await _run(
                (r) => r.cancel(_id, reason),
                tr('Đã huỷ hợp đồng.', 'Contract cancelled.'),
              );
            },
    );
    switch (status) {
      case ContractStatus.draft when client:
        return [
          _note(
            tr(
              'Bản nháp chỉ bạn thấy. Kiểm tra điều khoản, nhập thông tin pháp lý rồi gửi cho freelancer.',
              'Only you can see this draft. Check the terms, enter your legal details, then send it to the freelancer.',
            ),
          ),
          JobAction(
            label: tr('Gửi cho freelancer', 'Send to freelancer'),
            onPressed: _busy
                ? null
                : () async {
                    if (!await _confirm(
                      tr('Gửi hợp đồng?', 'Send the contract?'),
                      tr(
                        'Freelancer sẽ nhận phiên bản ${v.contract.version} để đọc và ký.',
                        'The freelancer will get version ${v.contract.version} to read and sign.',
                      ),
                      tr('Gửi', 'Send'),
                    )) {
                      return;
                    }
                    await _run(
                      (r) => r.send(_id),
                      tr('Đã gửi hợp đồng.', 'Contract sent.'),
                    );
                  },
          ),
          editTerms,
          party,
          cancel,
        ];
      case ContractStatus.sent:
        final signed = v.signedBy.contains(me);
        final ready = v.mine?.complete == true;
        return [
          if (signed)
            _note(
              tr(
                'Bạn đã ký phiên bản ${v.contract.version}. Đang chờ bên kia ký.',
                'You signed version ${v.contract.version}. Waiting for the other party to sign.',
              ),
            )
          else ...[
            if (!ready)
              _note(
                tr(
                  'Lưu thông tin pháp lý trước khi ký.',
                  'Save your legal details before signing.',
                ),
              ),
            JobAction(
              label: tr('Ký hợp đồng', 'Sign contract'),
              icon: Icons.draw_outlined,
              onPressed: _busy || !ready
                  ? null
                  : () async {
                      if (!await _confirm(
                        tr('Ký hợp đồng?', 'Sign the contract?'),
                        tr(
                          'Bạn ký phiên bản ${v.contract.version} và xác nhận đã đọc văn bản hợp đồng.',
                          'You sign version ${v.contract.version} and confirm you have read the contract text.',
                        ),
                        tr('Ký', 'Sign'),
                      )) {
                        return;
                      }
                      await _run(
                        (r) => r.sign(_id, v.contract.version, v.hash),
                        tr('Đã ký hợp đồng.', 'Contract signed.'),
                      );
                    },
            ),
          ],
          party,
          if (client) ...[editTerms, cancel],
          if (!client)
            JobAction(
              label: tr('Từ chối hợp đồng', 'Decline contract'),
              outlined: true,
              onPressed: _busy
                  ? null
                  : () async {
                      final reason = await askReason(
                        context,
                        title: tr('Từ chối hợp đồng', 'Decline contract'),
                        hint: tr('Lý do từ chối', 'Reason for declining'),
                        action: tr('Từ chối', 'Decline'),
                      );
                      if (reason == null) return;
                      await _run(
                        (r) => r.decline(_id, reason),
                        tr('Đã từ chối hợp đồng.', 'Contract declined.'),
                      );
                    },
            ),
        ];
      case ContractStatus.signed:
        return [
          JobAction(
            label: tr('Chấm dứt hợp đồng', 'End contract'),
            outlined: true,
            onPressed: _busy
                ? null
                : () async {
                    final t = await askTermination(context, me);
                    if (t == null) return;
                    await _run(
                      (r) => r.terminate(_id, t.$1, t.$2),
                      tr('Đã chấm dứt hợp đồng.', 'Contract ended.'),
                    );
                  },
          ),
        ];
      default:
        return const [];
    }
  }

  Widget _note(String text) => Text(text, style: workspaceText(11.5));

  Widget _termination(ContractView v, TerminationView t) {
    final canReply =
        v.myRole != null && v.myRole != t.byRole && t.response == null;
    return JobPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            tr(
              'Chấm dứt bởi ${t.byRole.label}',
              'Ended by the ${t.byRole.label}',
            ),
            style: workspaceText(13, strong: true),
          ),
          const SizedBox(height: 4),
          Text(terminationReasonLabel(t.reasonCode), style: workspaceText(12)),
          Text(t.explanation, style: workspaceText(11.5)),
          if (t.response case final r?) ...[
            const SizedBox(height: 8),
            Text(
              tr(
                'Giải trình của ${r.role.label}',
                'Response from the ${r.role.label}',
              ),
              style: workspaceText(12, strong: true),
            ),
            Text(r.text, style: workspaceText(11.5)),
          ],
          if (canReply) ...[
            const SizedBox(height: 8),
            JobAction(
              label: tr('Gửi giải trình', 'Send response'),
              outlined: true,
              compact: true,
              onPressed: _busy
                  ? null
                  : () async {
                      final text = await askReason(
                        context,
                        title: tr('Giải trình', 'Response'),
                        hint: tr(
                          'Bạn chỉ gửi được một lần',
                          'You can only send this once',
                        ),
                        action: tr('Gửi giải trình', 'Send response'),
                        max: maxTerminationText,
                      );
                      if (text == null) return;
                      await _run(
                        (r) => r.respond(_id, text),
                        tr('Đã gửi giải trình.', 'Response sent.'),
                      );
                    },
            ),
          ],
        ],
      ),
    );
  }

  Widget _progress(ContractView v, ProgressView p) {
    final writer =
        v.myRole == PartyRole.freelancer &&
        v.contract.status == ContractStatus.signed;
    return JobPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  tr('Tiến độ', 'Progress'),
                  style: workspaceText(13, strong: true),
                ),
              ),
              if (p.level >= 2)
                WorkspaceBadge(tr('Quá hạn', 'Overdue'), neutral: true),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            p.plans.isEmpty
                ? tr(
                    'Chưa xác nhận ngày bắt đầu.',
                    'Start date not confirmed yet.',
                  )
                : '${tr('Bắt đầu', 'Start')}: ${dmy(p.plans.first.startDate)}${p.plans.first.note.isEmpty ? '' : ' · ${p.plans.first.note}'}',
            style: workspaceText(11.5),
          ),
          for (final r in p.reminders.take(3))
            WorkspaceMeta(
              Icons.notifications_active_outlined,
              reminderText(r),
              size: 10.5,
            ),
          for (final u in p.updates.take(5)) ...[
            const SizedBox(height: 6),
            Text(
              '${u.at == null ? '' : '${formatDate(u.at!.toLocal())} · '}${u.note}',
              style: workspaceText(11.5),
            ),
            if (u.expectedDate case final d?)
              Text(
                tr('Dự kiến xong: ${dmy(d)}', 'Expected done: ${dmy(d)}'),
                style: workspaceText(10.5),
              ),
            for (final l in u.links)
              SelectableText(l, style: workspaceText(10.5)),
          ],
          if (writer) ...[
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: JobAction(
                    label: tr('Ngày bắt đầu', 'Start date'),
                    outlined: true,
                    compact: true,
                    onPressed: _busy
                        ? null
                        : () async {
                            final s = await askStartPlan(context, p);
                            if (s == null) return;
                            await _run(
                              (r) => r.startPlan(_id, s.$1, s.$2),
                              tr(
                                'Đã xác nhận ngày bắt đầu.',
                                'Start date confirmed.',
                              ),
                            );
                          },
                  ),
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: JobAction(
                    label: tr('Cập nhật tiến độ', 'Progress update'),
                    compact: true,
                    onPressed: _busy
                        ? null
                        : () async {
                            final u = await askProgress(context);
                            if (u == null) return;
                            await _run(
                              (r) => r.progress(
                                _id,
                                u.note,
                                expectedDate: u.expected,
                                links: u.links,
                              ),
                              tr(
                                'Đã gửi cập nhật tiến độ.',
                                'Progress update sent.',
                              ),
                            );
                          },
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _milestones(ContractView v) {
    final deliveries = v.deliveries;
    return JobPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Milestone', style: workspaceText(13, strong: true)),
          for (final m in v.milestones) ...[
            const Divider(height: 18),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Text(
                    '${m.seq}. ${m.title}',
                    style: workspaceText(12.5, strong: true),
                  ),
                ),
                Text(
                  formatVnd(m.amountVnd),
                  style: workspaceText(12, strong: true),
                ),
              ],
            ),
            Text(
              tr(
                'Hạn ${dmy(m.dueDate)} · nghiệm thu ${m.reviewDays} ngày · sửa tối đa ${m.maxRevisions} lần',
                'Due ${dmy(m.dueDate)} · ${m.reviewDays}-day review · up to ${m.maxRevisions} revisions',
              ),
              style: workspaceText(10.5),
            ),
            if (deliveries?.milestones.where((d) => d.seq == m.seq).firstOrNull
                case final d?)
              _delivery(v, d),
          ],
        ],
      ),
    );
  }

  Widget _delivery(ContractView v, MilestoneDelivery m) {
    final me = v.myRole;
    final signed = v.contract.status == ContractStatus.signed;
    final latest = m.deliveries.firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 6),
        Wrap(
          spacing: 8,
          runSpacing: 4,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            WorkspaceBadge(
              m.state.label,
              neutral: m.state == MilestoneState.open,
            ),
            Text(
              tr(
                'Đã sửa ${m.revisionsUsed}/${m.maxRevisions}',
                'Revised ${m.revisionsUsed}/${m.maxRevisions}',
              ),
              style: workspaceText(10.5),
            ),
            if (m.reviewDueAt case final d?
                when m.state == MilestoneState.inReview)
              Text(
                tr(
                  'Hạn nghiệm thu ${formatDate(d.toLocal())}',
                  'Review due ${formatDate(d.toLocal())}',
                ),
                style: workspaceText(10.5),
              ),
            if (m.late)
              WorkspaceBadge(tr('Nộp trễ', 'Submitted late'), neutral: true),
          ],
        ),
        for (final d in m.deliveries) ...[
          const SizedBox(height: 6),
          Text(
            '${tr('Bản', 'Version')} ${d.version}${d.at == null ? '' : ' · ${formatDate(d.at!.toLocal())}'}',
            style: workspaceText(11.5, strong: true),
          ),
          Text(d.note, style: workspaceText(11.5)),
          for (final l in d.links)
            SelectableText(l, style: workspaceText(10.5)),
          for (final f in d.files)
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                style: TextButton.styleFrom(
                  padding: EdgeInsets.zero,
                  visualDensity: VisualDensity.compact,
                ),
                icon: const Icon(Icons.attach_file_rounded, size: 16),
                label: Text(
                  f.expired
                      ? tr(
                          '${f.file.filename} (hết hạn lưu)',
                          '${f.file.filename} (storage expired)',
                        )
                      : f.file.filename,
                ),
                onPressed: f.expired
                    ? null
                    : () => openDeliveryFile(ref, context, _id, m.seq, f),
              ),
            ),
          if (d.review case final r?)
            Text(
              r.decision == 'revision_requested'
                  ? tr(
                      'Yêu cầu sửa: ${r.reason}',
                      'Changes requested: ${r.reason}',
                    )
                  : r.decision == 'auto_accepted'
                  ? tr(
                      'Tự nghiệm thu khi hết hạn',
                      'Auto-accepted when the review period ends',
                    )
                  : tr('Đã nghiệm thu', 'Accepted'),
              style: workspaceText(11),
            ),
        ],
        if (signed && me == PartyRole.freelancer && m.deliverable) ...[
          const SizedBox(height: 6),
          JobAction(
            label: m.deliveries.isEmpty
                ? tr('Nộp bàn giao', 'Submit delivery')
                : tr('Nộp bản sửa', 'Submit revision'),
            compact: true,
            onPressed: _busy
                ? null
                : () =>
                      openDeliverySheet(context, contractId: _id, milestone: m),
          ),
        ],
        if (signed &&
            me == PartyRole.client &&
            m.state == MilestoneState.inReview &&
            m.reviewOpen &&
            latest != null) ...[
          const SizedBox(height: 6),
          Row(
            children: [
              Expanded(
                child: JobAction(
                  label: tr('Yêu cầu sửa', 'Request changes'),
                  outlined: true,
                  compact: true,
                  onPressed: _busy || m.revisionsUsed >= m.maxRevisions
                      ? null
                      : () async {
                          final reason = await askReason(
                            context,
                            title: tr('Yêu cầu sửa', 'Request changes'),
                            hint: tr(
                              'Cần sửa những gì?',
                              'What needs to change?',
                            ),
                            action: tr('Gửi yêu cầu', 'Send request'),
                            max: maxRevisionReason,
                          );
                          if (reason == null) return;
                          await _run(
                            (r) => r.requestRevision(_id, latest.id, reason),
                            tr('Đã gửi yêu cầu sửa.', 'Change request sent.'),
                          );
                        },
                ),
              ),
              const SizedBox(width: 6),
              Expanded(
                child: JobAction(
                  label: tr('Nghiệm thu', 'Accept'),
                  compact: true,
                  onPressed: _busy
                      ? null
                      : () async {
                          if (!await _confirm(
                            tr(
                              'Nghiệm thu milestone?',
                              'Accept the milestone?',
                            ),
                            tr(
                              'Bạn xác nhận bản ${latest.version} của "${m.title}" đạt yêu cầu. Không hoàn tác được.',
                              'You confirm version ${latest.version} of "${m.title}" meets the requirements. This cannot be undone.',
                            ),
                            tr('Nghiệm thu', 'Accept'),
                          )) {
                            return;
                          }
                          await _run(
                            (r) => r.accept(_id, latest.id),
                            tr('Đã nghiệm thu.', 'Accepted.'),
                          );
                        },
                ),
              ),
            ],
          ),
        ],
      ],
    );
  }

  Widget _terms(ContractView v) {
    final c = v.contract;
    Widget row(String k, String val) => Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(width: 110, child: Text(k, style: workspaceText(11))),
          Expanded(child: Text(val, style: workspaceText(11.5, strong: true))),
        ],
      ),
    );
    return JobPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            tr('Điều khoản', 'Terms'),
            style: workspaceText(13, strong: true),
          ),
          row(
            tr('Quyền', 'Rights'),
            rightsLabels[c.rightsKind] ?? c.rightsKind,
          ),
          if (c.rightsKind != 'assignment')
            row(
              tr('Thời hạn license', 'License term'),
              tr(
                '${c.licenseTermMonths} tháng',
                '${c.licenseTermMonths} months',
              ),
            ),
          row(tr('Lãnh thổ', 'Territory'), c.territory),
          if (c.field.isNotEmpty) row(tr('Lĩnh vực', 'Field of use'), c.field),
          row(
            'Portfolio',
            c.portfolio == 'after_days'
                ? tr(
                    'Sau ${c.portfolioDays} ngày',
                    'After ${c.portfolioDays} days',
                  )
                : portfolioLabels[c.portfolio] ?? c.portfolio,
          ),
        ],
      ),
    );
  }

  Widget _parties(ContractView v) => JobPanel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(tr('Các bên', 'Parties'), style: workspaceText(13, strong: true)),
        for (final role in PartyRole.values) ...[
          const SizedBox(height: 6),
          Row(
            children: [
              Expanded(
                child: Text(role.label, style: workspaceText(12, strong: true)),
              ),
              if (v.signedBy.contains(role))
                WorkspaceBadge(tr('Đã ký', 'Signed'))
              else if (v.contract.status == ContractStatus.sent)
                WorkspaceBadge(tr('Chưa ký', 'Not signed'), neutral: true),
            ],
          ),
          Text(
            v.party(role)?.complete == true
                ? '${v.party(role)!.legalName} · ${v.party(role)!.address}'
                : tr('Chưa nhập thông tin pháp lý', 'No legal details yet'),
            style: workspaceText(11.5),
          ),
        ],
      ],
    ),
  );
}

class _ContractText extends StatelessWidget {
  const _ContractText(this.title, this.text);
  final String title, text;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(
        title.isEmpty ? tr('Văn bản hợp đồng', 'Contract text') : title,
      ),
    ),
    body: SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: SelectableText(text, style: workspaceText(13)),
      ),
    ),
  );
}
