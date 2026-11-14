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
              child: const Text('Huỷ'),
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
      title: 'Chi tiết hợp đồng',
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
          label: 'Bảng task',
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
        label: 'Xem văn bản hợp đồng',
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
                v.jobTitle.isEmpty ? 'Hợp đồng' : v.jobTitle,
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
              'Phiên bản ${v.contract.version}',
            ),
            WorkspaceMeta(Icons.payments_outlined, formatVnd(v.totalVnd)),
            if (v.myRole case final r?)
              WorkspaceMeta(Icons.person_outline, 'Bạn là ${r.label}'),
          ],
        ),
        if (v.contract.declineReason.isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(
            'Lý do từ chối: ${v.contract.declineReason}',
            style: workspaceText(11.5),
          ),
        ],
        if (v.contract.cancelReason.isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(
            'Lý do huỷ: ${v.contract.cancelReason}',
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
          ? 'Sửa thông tin pháp lý'
          : 'Nhập thông tin pháp lý',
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
                'Đã lưu thông tin pháp lý.',
              );
            },
    );
    final editTerms = JobAction(
      label: 'Sửa điều khoản',
      outlined: true,
      onPressed: _busy
          ? null
          : () => context.push(RouteNames.contractTermsPath(_id)),
    );
    final cancel = JobAction(
      label: 'Huỷ hợp đồng',
      outlined: true,
      onPressed: _busy
          ? null
          : () async {
              final reason = await askReason(
                context,
                title: 'Huỷ hợp đồng',
                hint: 'Lý do huỷ',
                action: 'Huỷ hợp đồng',
              );
              if (reason == null) return;
              await _run((r) => r.cancel(_id, reason), 'Đã huỷ hợp đồng.');
            },
    );
    switch (status) {
      case ContractStatus.draft when client:
        return [
          _note(
            'Bản nháp chỉ bạn thấy. Kiểm tra điều khoản, nhập thông tin pháp lý rồi gửi cho freelancer.',
          ),
          JobAction(
            label: 'Gửi cho freelancer',
            onPressed: _busy
                ? null
                : () async {
                    if (!await _confirm(
                      'Gửi hợp đồng?',
                      'Freelancer sẽ nhận phiên bản ${v.contract.version} để đọc và ký.',
                      'Gửi',
                    )) {
                      return;
                    }
                    await _run((r) => r.send(_id), 'Đã gửi hợp đồng.');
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
              'Bạn đã ký phiên bản ${v.contract.version}. Đang chờ bên kia ký.',
            )
          else ...[
            if (!ready) _note('Lưu thông tin pháp lý trước khi ký.'),
            JobAction(
              label: 'Ký hợp đồng',
              icon: Icons.draw_outlined,
              onPressed: _busy || !ready
                  ? null
                  : () async {
                      if (!await _confirm(
                        'Ký hợp đồng?',
                        'Bạn ký phiên bản ${v.contract.version} và xác nhận đã đọc văn bản hợp đồng.',
                        'Ký',
                      )) {
                        return;
                      }
                      await _run(
                        (r) => r.sign(_id, v.contract.version, v.hash),
                        'Đã ký hợp đồng.',
                      );
                    },
            ),
          ],
          party,
          if (client) ...[editTerms, cancel],
          if (!client)
            JobAction(
              label: 'Từ chối hợp đồng',
              outlined: true,
              onPressed: _busy
                  ? null
                  : () async {
                      final reason = await askReason(
                        context,
                        title: 'Từ chối hợp đồng',
                        hint: 'Lý do từ chối',
                        action: 'Từ chối',
                      );
                      if (reason == null) return;
                      await _run(
                        (r) => r.decline(_id, reason),
                        'Đã từ chối hợp đồng.',
                      );
                    },
            ),
        ];
      case ContractStatus.signed:
        return [
          JobAction(
            label: 'Chấm dứt hợp đồng',
            outlined: true,
            onPressed: _busy
                ? null
                : () async {
                    final t = await askTermination(context, me);
                    if (t == null) return;
                    await _run(
                      (r) => r.terminate(_id, t.$1, t.$2),
                      'Đã chấm dứt hợp đồng.',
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
            'Chấm dứt bởi ${t.byRole.label}',
            style: workspaceText(13, strong: true),
          ),
          const SizedBox(height: 4),
          Text(terminationReasonLabel(t.reasonCode), style: workspaceText(12)),
          Text(t.explanation, style: workspaceText(11.5)),
          if (t.response case final r?) ...[
            const SizedBox(height: 8),
            Text(
              'Giải trình của ${r.role.label}',
              style: workspaceText(12, strong: true),
            ),
            Text(r.text, style: workspaceText(11.5)),
          ],
          if (canReply) ...[
            const SizedBox(height: 8),
            JobAction(
              label: 'Gửi giải trình',
              outlined: true,
              compact: true,
              onPressed: _busy
                  ? null
                  : () async {
                      final text = await askReason(
                        context,
                        title: 'Giải trình',
                        hint: 'Bạn chỉ gửi được một lần',
                        action: 'Gửi giải trình',
                        max: maxTerminationText,
                      );
                      if (text == null) return;
                      await _run(
                        (r) => r.respond(_id, text),
                        'Đã gửi giải trình.',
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
                child: Text('Tiến độ', style: workspaceText(13, strong: true)),
              ),
              if (p.level >= 2) const WorkspaceBadge('Quá hạn', neutral: true),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            p.plans.isEmpty
                ? 'Chưa xác nhận ngày bắt đầu.'
                : 'Bắt đầu: ${dmy(p.plans.first.startDate)}${p.plans.first.note.isEmpty ? '' : ' · ${p.plans.first.note}'}',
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
              Text('Dự kiến xong: ${dmy(d)}', style: workspaceText(10.5)),
            for (final l in u.links)
              SelectableText(l, style: workspaceText(10.5)),
          ],
          if (writer) ...[
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: JobAction(
                    label: 'Ngày bắt đầu',
                    outlined: true,
                    compact: true,
                    onPressed: _busy
                        ? null
                        : () async {
                            final s = await askStartPlan(context, p);
                            if (s == null) return;
                            await _run(
                              (r) => r.startPlan(_id, s.$1, s.$2),
                              'Đã xác nhận ngày bắt đầu.',
                            );
                          },
                  ),
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: JobAction(
                    label: 'Cập nhật tiến độ',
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
                              'Đã gửi cập nhật tiến độ.',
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
              'Hạn ${dmy(m.dueDate)} · nghiệm thu ${m.reviewDays} ngày · sửa tối đa ${m.maxRevisions} lần',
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
              'Đã sửa ${m.revisionsUsed}/${m.maxRevisions}',
              style: workspaceText(10.5),
            ),
            if (m.reviewDueAt case final d?
                when m.state == MilestoneState.inReview)
              Text(
                'Hạn nghiệm thu ${formatDate(d.toLocal())}',
                style: workspaceText(10.5),
              ),
            if (m.late) const WorkspaceBadge('Nộp trễ', neutral: true),
          ],
        ),
        for (final d in m.deliveries) ...[
          const SizedBox(height: 6),
          Text(
            'Bản ${d.version}${d.at == null ? '' : ' · ${formatDate(d.at!.toLocal())}'}',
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
                      ? '${f.file.filename} (hết hạn lưu)'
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
                  ? 'Yêu cầu sửa: ${r.reason}'
                  : r.decision == 'auto_accepted'
                  ? 'Tự nghiệm thu khi hết hạn'
                  : 'Đã nghiệm thu',
              style: workspaceText(11),
            ),
        ],
        if (signed && me == PartyRole.freelancer && m.deliverable) ...[
          const SizedBox(height: 6),
          JobAction(
            label: m.deliveries.isEmpty ? 'Nộp bàn giao' : 'Nộp bản sửa',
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
                  label: 'Yêu cầu sửa',
                  outlined: true,
                  compact: true,
                  onPressed: _busy || m.revisionsUsed >= m.maxRevisions
                      ? null
                      : () async {
                          final reason = await askReason(
                            context,
                            title: 'Yêu cầu sửa',
                            hint: 'Cần sửa những gì?',
                            action: 'Gửi yêu cầu',
                            max: maxRevisionReason,
                          );
                          if (reason == null) return;
                          await _run(
                            (r) => r.requestRevision(_id, latest.id, reason),
                            'Đã gửi yêu cầu sửa.',
                          );
                        },
                ),
              ),
              const SizedBox(width: 6),
              Expanded(
                child: JobAction(
                  label: 'Nghiệm thu',
                  compact: true,
                  onPressed: _busy
                      ? null
                      : () async {
                          if (!await _confirm(
                            'Nghiệm thu milestone?',
                            'Bạn xác nhận bản ${latest.version} của "${m.title}" đạt yêu cầu. Không hoàn tác được.',
                            'Nghiệm thu',
                          )) {
                            return;
                          }
                          await _run(
                            (r) => r.accept(_id, latest.id),
                            'Đã nghiệm thu.',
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
          Text('Điều khoản', style: workspaceText(13, strong: true)),
          row('Quyền', rightsLabels[c.rightsKind] ?? c.rightsKind),
          if (c.rightsKind != 'assignment')
            row('Thời hạn license', '${c.licenseTermMonths} tháng'),
          row('Lãnh thổ', c.territory),
          if (c.field.isNotEmpty) row('Lĩnh vực', c.field),
          row(
            'Portfolio',
            c.portfolio == 'after_days'
                ? 'Sau ${c.portfolioDays} ngày'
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
        Text('Các bên', style: workspaceText(13, strong: true)),
        for (final role in PartyRole.values) ...[
          const SizedBox(height: 6),
          Row(
            children: [
              Expanded(
                child: Text(role.label, style: workspaceText(12, strong: true)),
              ),
              if (v.signedBy.contains(role))
                const WorkspaceBadge('Đã ký')
              else if (v.contract.status == ContractStatus.sent)
                const WorkspaceBadge('Chưa ký', neutral: true),
            ],
          ),
          Text(
            v.party(role)?.complete == true
                ? '${v.party(role)!.legalName} · ${v.party(role)!.address}'
                : 'Chưa nhập thông tin pháp lý',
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
    appBar: AppBar(title: Text(title.isEmpty ? 'Văn bản hợp đồng' : title)),
    body: SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: SelectableText(text, style: workspaceText(13)),
      ),
    ),
  );
}
