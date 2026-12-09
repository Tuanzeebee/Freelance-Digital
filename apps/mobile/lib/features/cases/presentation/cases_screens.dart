import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/media/open_file.dart';
import '../../../shared/widgets/async_view.dart';
import '../../contracts/presentation/widgets/contract_sheets.dart';
import '../../jobs/presentation/widgets/job_workspace_ui.dart';
import '../../jobs/presentation/widgets/jobs_ui.dart';
import '../data/cases_repository.dart';
import '../providers/cases_providers.dart';
import '../../../core/config/app_prefs.dart';

/// My order disputes (T11).
class CasesScreen extends ConsumerWidget {
  const CasesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => JobWorkspaceFrame(
    title: tr('Tranh chấp', 'Disputes'),
    subtitle: tr(
      'Khiếu nại đơn hàng bạn mua hoặc bán',
      'Claims on orders you bought or sold',
    ),
    backFallback: RouteNames.more,
    children: [
      AsyncView(
        value: ref.watch(myCasesProvider),
        onRetry: () => ref.invalidate(myCasesProvider),
        data: (cases) => cases.isEmpty
            ? JobPanel(
                child: Text(
                  tr(
                    'Bạn chưa có tranh chấp nào. Khiếu nại một đơn trong thời hạn bảo chứng ở Chi tiết đơn.',
                    'You have no disputes. File a claim on an order during its protection period in Order details.',
                  ),
                  style: workspaceText(12),
                ),
              )
            : Column(
                children: [
                  for (final c in cases)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Material(
                        color: Colors.transparent,
                        child: InkWell(
                          borderRadius: BorderRadius.circular(15),
                          onTap: () =>
                              context.push(RouteNames.casePath(c.caseNo)),
                          child: JobPanel(
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        c.caseNo,
                                        style: workspaceText(13, strong: true),
                                      ),
                                      if (c.createdAt case final at?)
                                        Text(
                                          tr(
                                            'Mở ngày ${formatDate(at)}',
                                            'Opened ${formatDate(at)}',
                                          ),
                                          style: workspaceText(11),
                                        ),
                                    ],
                                  ),
                                ),
                                WorkspaceBadge(
                                  c.statusLabel,
                                  neutral: caseClosed(c.status),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
      ),
    ],
  );
}

/// The money of a post-release claim (ADR-053 D6).
class _ClaimAmounts extends ConsumerWidget {
  const _ClaimAmounts(this.dispute);
  final DisputeCase dispute;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final orderId = dispute.orderId;
    final approved = orderId == null
        ? null
        : ref.watch(claimApprovedProvider(orderId)).value;
    Widget row(String label, int? vnd) => vnd == null
        ? const SizedBox.shrink()
        : Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(
              children: [
                Expanded(child: AppText.bodySM(label)),
                AppText.price(formatVnd(vnd), align: TextAlign.end),
              ],
            ),
          );
    return JobPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AppText.label(
            tr('Khiếu nại sau hoàn tất', 'Claim after completion'),
            color: AppColors.textPrimary,
          ),
          const SizedBox(height: 4),
          row(tr('Yêu cầu hoàn', 'Refund requested'), dispute.amountVnd),
          row(tr('Tối đa', 'Maximum'), dispute.maxAmountVnd),
          row(tr('Được duyệt', 'Approved'), approved),
        ],
      ),
    );
  }
}

/// One dispute: where it stands, the thread, the evidence and what this
/// party may do now; the server re-checks every action.
class CaseDetailScreen extends ConsumerStatefulWidget {
  const CaseDetailScreen({super.key, required this.caseNo});
  final String caseNo;

  @override
  ConsumerState<CaseDetailScreen> createState() => _CaseDetailScreenState();
}

class _CaseDetailScreenState extends ConsumerState<CaseDetailScreen> {
  final _message = TextEditingController();
  bool _busy = false;

  String get _no => widget.caseNo;
  CasesRepository get _repo => ref.read(casesRepositoryProvider);

  @override
  void dispose() {
    _message.dispose();
    super.dispose();
  }

  void _say(String m) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(m)));

  Future<void> _run(Future<void> Function() write, String done) async {
    setState(() => _busy = true);
    try {
      await write();
      ref
        ..invalidate(caseDetailProvider(_no))
        ..invalidate(myCasesProvider);
      if (mounted) _say(done);
    } catch (e) {
      if (mounted) _say(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<bool> _confirm(String title, String body) async =>
      await showDialog<bool>(
        context: context,
        builder: (d) => AlertDialog(
          title: Text(title),
          content: Text(body),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(d, false),
              child: Text(tr('Huỷ', 'Cancel')),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(d, true),
              child: Text(tr('Đồng ý', 'Agree')),
            ),
          ],
        ),
      ) ??
      false;

  Future<void> _addEvidence() async {
    final kind = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (s) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final (k, label, icon) in [
              (
                'text',
                tr('Mô tả bằng chữ', 'Written description'),
                Icons.notes_rounded,
              ),
              ('link', tr('Đường link', 'Link'), Icons.link_rounded),
              (
                'file',
                tr('Tệp hoặc ảnh chụp', 'File or screenshot'),
                Icons.upload_file_rounded,
              ),
            ])
              ListTile(
                leading: Icon(icon),
                title: Text(label),
                onTap: () => Navigator.pop(s, k),
              ),
          ],
        ),
      ),
    );
    if (!mounted || kind == null) return;
    if (kind == 'file') {
      final files = await ref.read(pickFilesProvider)();
      if (files.isEmpty) return;
      await _run(() async {
        for (final f in files) {
          await _repo.evidenceFile(_no, f.name, f.bytes);
        }
      }, tr('Đã gửi bằng chứng.', 'Evidence sent.'));
      return;
    }
    final text = await askReason(
      context,
      title: kind == 'link'
          ? tr('Thêm link bằng chứng', 'Add evidence link')
          : tr('Thêm bằng chứng', 'Add evidence'),
      hint: kind == 'link'
          ? 'https://…'
          : tr('Mô tả điều bạn thấy', 'Describe what you saw'),
      action: tr('Gửi bằng chứng', 'Send evidence'),
      max: kind == 'link' ? 2000 : maxCaseMessage,
    );
    if (text == null) return;
    await _run(
      () => kind == 'link'
          ? _repo.evidenceLink(_no, text)
          : _repo.evidenceText(_no, text),
      tr('Đã gửi bằng chứng.', 'Evidence sent.'),
    );
  }

  Future<void> _respond() async {
    final action = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (s) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final (k, label) in [
              ('accept_refund', tr('Đồng ý hoàn tiền', 'Agree to refund')),
              (
                'offer',
                tr(
                  'Đề nghị sửa trong thời hạn',
                  'Offer to fix within a deadline',
                ),
              ),
              (
                'contest',
                tr(
                  'Không đồng ý, để quản trị viên xét',
                  'Disagree, let an admin review',
                ),
              ),
            ])
              ListTile(title: Text(label), onTap: () => Navigator.pop(s, k)),
          ],
        ),
      ),
    );
    if (!mounted || action == null) return;
    DateTime? due;
    if (action == 'offer') {
      final now = DateTime.now();
      final d = await showDatePicker(
        context: context,
        firstDate: now.add(const Duration(days: 1)),
        lastDate: now.add(const Duration(days: maxFixDays)),
        helpText: tr('Sửa xong trước ngày', 'Fixed by'),
      );
      if (d == null || !mounted) return;
      due = DateTime(d.year, d.month, d.day, 23, 59);
    }
    final message = await askReason(
      context,
      title: tr('Trả lời người mua', 'Reply to buyer'),
      hint: tr('Giải thích ngắn gọn', 'Short explanation'),
      action: tr('Gửi trả lời', 'Send reply'),
      max: maxCaseMessage,
    );
    if (message == null) return;
    await _run(
      () => _repo.sellerRespond(_no, action, message: message, fixDueAt: due),
      tr('Đã gửi trả lời.', 'Reply sent.'),
    );
  }

  Future<void> _appeal(CaseDetail c) async {
    final reason = await askReason(
      context,
      title: tr('Kháng nghị', 'Appeal'),
      hint: tr(
        'Lý do (ít nhất $minAppeal ký tự)',
        'Reason (at least $minAppeal characters)',
      ),
      action: tr('Gửi kháng nghị', 'Send appeal'),
      max: maxAppeal,
    );
    if (reason == null) return;
    if (reason.runes.length < minAppeal) {
      _say(
        tr(
          'Lý do kháng nghị cần ít nhất $minAppeal ký tự.',
          'The appeal reason needs at least $minAppeal characters.',
        ),
      );
      return;
    }
    // A new piece of evidence goes with the appeal (1–20 required).
    final id = await _repo.evidenceText(_no, reason).catchError((Object e) {
      if (mounted) _say(errorText(e));
      return '';
    });
    if (id.isEmpty) return;
    await _run(
      () => _repo.appeal(_no, reason, [id]),
      tr('Đã gửi kháng nghị.', 'Appeal sent.'),
    );
  }

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(caseDetailProvider(_no));
    return JobWorkspaceFrame(
      title: tr('Khiếu nại $_no', 'Claim $_no'),
      backFallback: RouteNames.cases,
      children: [
        AsyncView(
          value: value,
          onRetry: () => ref.invalidate(caseDetailProvider(_no)),
          data: _body,
        ),
      ],
    );
  }

  Widget _body(CaseDetail c) {
    final d = c.dispute;
    final step = casePartyStep(d.status);
    final steps = casePartyStepsFor(d.kind);
    const gap = SizedBox(height: 10);
    Widget action(
      String label,
      VoidCallback? onPressed, {
      bool outlined = false,
    }) => Padding(
      padding: const EdgeInsets.only(top: 6),
      child: JobAction(
        label: label,
        outlined: outlined,
        onPressed: _busy ? null : onPressed,
      ),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        JobPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      c.role == 'seller'
                          ? tr('Bạn là người bán', 'You are the seller')
                          : tr('Bạn là người mua', 'You are the buyer'),
                      style: workspaceText(12),
                    ),
                  ),
                  WorkspaceBadge(d.statusLabel, neutral: caseClosed(d.status)),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  for (final (i, s) in steps.indexed)
                    Expanded(
                      child: Column(
                        children: [
                          Icon(
                            i <= step
                                ? Icons.check_circle_rounded
                                : Icons.radio_button_unchecked,
                            size: 18,
                            color: i <= step ? JobsStyle.blue : JobsStyle.muted,
                          ),
                          Text(
                            s.$1,
                            textAlign: TextAlign.center,
                            style: workspaceText(10),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
              if (d.deadlineAt case final at? when c.open) ...[
                const SizedBox(height: 6),
                Text(
                  tr(
                    'Hạn bước này: ${formatDateTime(at)}',
                    'This step is due: ${formatDateTime(at)}',
                  ),
                  style: workspaceText(11),
                ),
              ],
              if (d.orderId case final orderId?)
                TextButton(
                  onPressed: () =>
                      context.push(RouteNames.orderDetailPath(orderId)),
                  child: Text(tr('Xem đơn hàng', 'View order')),
                ),
            ],
          ),
        ),
        if (d.postRelease) ...[gap, _ClaimAmounts(d)],
        if (c.canRespond)
          action(tr('Trả lời khiếu nại', 'Reply to claim'), _respond),
        if (c.canAnswerOffer) ...[
          action(
            tr('Đồng ý đề nghị sửa', 'Accept the fix offer'),
            () => _run(
              () => _repo.answerOffer(_no, 'accept'),
              tr('Đã đồng ý đề nghị.', 'Offer accepted.'),
            ),
          ),
          action(
            tr('Từ chối đề nghị', 'Decline the offer'),
            () => _run(
              () => _repo.answerOffer(_no, 'reject'),
              tr('Đã từ chối đề nghị.', 'Offer declined.'),
            ),
            outlined: true,
          ),
        ],
        if (c.canAcceptDecision)
          action(tr('Chấp nhận phán quyết', 'Accept the decision'), () async {
            if (await _confirm(
              tr('Chấp nhận phán quyết?', 'Accept the decision?'),
              tr(
                'Bạn không kháng nghị được nữa.',
                'You will not be able to appeal anymore.',
              ),
            )) {
              await _run(
                () => _repo.acceptDecision(_no),
                tr('Đã chấp nhận phán quyết.', 'Decision accepted.'),
              );
            }
          }),
        if (c.canAppeal)
          action(tr('Kháng nghị', 'Appeal'), () => _appeal(c), outlined: true),
        if (c.canWithdraw)
          action(tr('Rút khiếu nại', 'Withdraw claim'), () async {
            if (await _confirm(
              tr('Rút khiếu nại?', 'Withdraw the claim?'),
              tr(
                'Đơn quay lại thời hạn bảo chứng như trước.',
                'The order goes back to its protection period as before.',
              ),
            )) {
              await _run(
                () => _repo.withdraw(_no),
                tr('Đã rút khiếu nại.', 'Claim withdrawn.'),
              );
            }
          }, outlined: true),
        if (c.decisions.isNotEmpty) ...[
          gap,
          JobPanel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  tr('Phán quyết', 'Decision'),
                  style: workspaceText(13, strong: true),
                ),
                for (final dec in c.decisions) ...[
                  const SizedBox(height: 6),
                  Text(
                    outcomeLabels[dec.outcome] ?? dec.outcome,
                    style: workspaceText(12, strong: true),
                  ),
                  Text(dec.rationale, style: workspaceText(11.5)),
                ],
              ],
            ),
          ),
        ],
        gap,
        JobPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      tr('Bằng chứng', 'Evidence'),
                      style: workspaceText(13, strong: true),
                    ),
                  ),
                  if (c.open)
                    IconButton(
                      tooltip: tr('Thêm bằng chứng', 'Add evidence'),
                      icon: const Icon(Icons.add_rounded),
                      onPressed: _busy ? null : _addEvidence,
                    ),
                ],
              ),
              if (c.evidence.isEmpty)
                Text(
                  tr('Chưa có bằng chứng.', 'No evidence yet.'),
                  style: workspaceText(11.5),
                ),
              for (final e in c.evidence)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text(
                    '${e.party == c.role
                        ? tr('Bạn', 'You')
                        : e.party == 'seller'
                        ? tr('Người bán', 'Seller')
                        : tr('Người mua', 'Buyer')}: '
                    '${switch (e.kind) {
                      'text' => e.text,
                      'link' => e.url,
                      _ => '${e.filename}${e.scanStatus == 'clean' ? '' : tr(' (đang quét)', ' (scanning)')}',
                    }}',
                    style: workspaceText(11.5),
                  ),
                ),
            ],
          ),
        ),
        gap,
        JobPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                tr('Trao đổi', 'Messages'),
                style: workspaceText(13, strong: true),
              ),
              if (c.messages.isEmpty)
                Text(
                  tr('Chưa có tin nhắn.', 'No messages yet.'),
                  style: workspaceText(11.5),
                ),
              for (final m in c.messages)
                Align(
                  alignment: m.party == c.role
                      ? Alignment.centerRight
                      : Alignment.centerLeft,
                  child: Container(
                    margin: const EdgeInsets.only(top: 6),
                    padding: const EdgeInsets.all(8),
                    constraints: const BoxConstraints(maxWidth: 280),
                    decoration: BoxDecoration(
                      color: m.party == c.role
                          ? JobsStyle.tint
                          : AppColors.tone(
                              const Color(0xFFF2F4F8),
                              const Color(0xFF1E293B),
                            ),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(m.body, style: workspaceText(11.5)),
                  ),
                ),
              if (c.open) ...[
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        key: const Key('case-message'),
                        controller: _message,
                        maxLength: maxCaseMessage,
                        minLines: 1,
                        maxLines: 4,
                        decoration: JobsStyle.input(
                          context,
                          hint: tr(
                            'Nhắn trong vụ việc',
                            'Message in this case',
                          ),
                        ).copyWith(counterText: ''),
                      ),
                    ),
                    IconButton(
                      tooltip: tr('Gửi tin nhắn', 'Send message'),
                      icon: const Icon(Icons.send_rounded),
                      onPressed: _busy
                          ? null
                          : () {
                              final body = _message.text.trim();
                              if (body.isEmpty) return;
                              _run(() async {
                                await _repo.message(_no, body);
                                _message.clear();
                              }, tr('Đã gửi tin nhắn.', 'Message sent.'));
                            },
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}
