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

/// My order disputes (T11).
class CasesScreen extends ConsumerWidget {
  const CasesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => JobWorkspaceFrame(
    title: 'Tranh chấp',
    subtitle: 'Khiếu nại đơn hàng bạn mua hoặc bán',
    backFallback: RouteNames.more,
    children: [
      AsyncView(
        value: ref.watch(myCasesProvider),
        onRetry: () => ref.invalidate(myCasesProvider),
        data: (cases) => cases.isEmpty
            ? JobPanel(
                child: Text(
                  'Bạn chưa có tranh chấp nào. Khiếu nại một đơn trong thời hạn bảo chứng ở Chi tiết đơn.',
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
                                          'Mở ngày ${formatDate(at)}',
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
          AppText.label('Khiếu nại sau hoàn tất', color: AppColors.textPrimary),
          const SizedBox(height: 4),
          row('Yêu cầu hoàn', dispute.amountVnd),
          row('Tối đa', dispute.maxAmountVnd),
          row('Được duyệt', approved),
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
              child: const Text('Huỷ'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(d, true),
              child: const Text('Đồng ý'),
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
              ('text', 'Mô tả bằng chữ', Icons.notes_rounded),
              ('link', 'Đường link', Icons.link_rounded),
              ('file', 'Tệp hoặc ảnh chụp', Icons.upload_file_rounded),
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
      }, 'Đã gửi bằng chứng.');
      return;
    }
    final text = await askReason(
      context,
      title: kind == 'link' ? 'Thêm link bằng chứng' : 'Thêm bằng chứng',
      hint: kind == 'link' ? 'https://…' : 'Mô tả điều bạn thấy',
      action: 'Gửi bằng chứng',
      max: kind == 'link' ? 2000 : maxCaseMessage,
    );
    if (text == null) return;
    await _run(
      () => kind == 'link'
          ? _repo.evidenceLink(_no, text)
          : _repo.evidenceText(_no, text),
      'Đã gửi bằng chứng.',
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
              ('accept_refund', 'Đồng ý hoàn tiền'),
              ('offer', 'Đề nghị sửa trong thời hạn'),
              ('contest', 'Không đồng ý, để quản trị viên xét'),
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
        helpText: 'Sửa xong trước ngày',
      );
      if (d == null || !mounted) return;
      due = DateTime(d.year, d.month, d.day, 23, 59);
    }
    final message = await askReason(
      context,
      title: 'Trả lời người mua',
      hint: 'Giải thích ngắn gọn',
      action: 'Gửi trả lời',
      max: maxCaseMessage,
    );
    if (message == null) return;
    await _run(
      () => _repo.sellerRespond(_no, action, message: message, fixDueAt: due),
      'Đã gửi trả lời.',
    );
  }

  Future<void> _appeal(CaseDetail c) async {
    final reason = await askReason(
      context,
      title: 'Kháng nghị',
      hint: 'Lý do (ít nhất $minAppeal ký tự)',
      action: 'Gửi kháng nghị',
      max: maxAppeal,
    );
    if (reason == null) return;
    if (reason.runes.length < minAppeal) {
      _say('Lý do kháng nghị cần ít nhất $minAppeal ký tự.');
      return;
    }
    // A new piece of evidence goes with the appeal (1–20 required).
    final id = await _repo.evidenceText(_no, reason).catchError((Object e) {
      if (mounted) _say(errorText(e));
      return '';
    });
    if (id.isEmpty) return;
    await _run(() => _repo.appeal(_no, reason, [id]), 'Đã gửi kháng nghị.');
  }

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(caseDetailProvider(_no));
    return JobWorkspaceFrame(
      title: 'Khiếu nại $_no',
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
                          ? 'Bạn là người bán'
                          : 'Bạn là người mua',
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
                  'Hạn bước này: ${formatDateTime(at)}',
                  style: workspaceText(11),
                ),
              ],
              if (d.orderId case final orderId?)
                TextButton(
                  onPressed: () =>
                      context.push(RouteNames.orderDetailPath(orderId)),
                  child: const Text('Xem đơn hàng'),
                ),
            ],
          ),
        ),
        if (d.postRelease) ...[gap, _ClaimAmounts(d)],
        if (c.canRespond) action('Trả lời khiếu nại', _respond),
        if (c.canAnswerOffer) ...[
          action(
            'Đồng ý đề nghị sửa',
            () => _run(
              () => _repo.answerOffer(_no, 'accept'),
              'Đã đồng ý đề nghị.',
            ),
          ),
          action(
            'Từ chối đề nghị',
            () => _run(
              () => _repo.answerOffer(_no, 'reject'),
              'Đã từ chối đề nghị.',
            ),
            outlined: true,
          ),
        ],
        if (c.canAcceptDecision)
          action('Chấp nhận phán quyết', () async {
            if (await _confirm(
              'Chấp nhận phán quyết?',
              'Bạn không kháng nghị được nữa.',
            )) {
              await _run(
                () => _repo.acceptDecision(_no),
                'Đã chấp nhận phán quyết.',
              );
            }
          }),
        if (c.canAppeal) action('Kháng nghị', () => _appeal(c), outlined: true),
        if (c.canWithdraw)
          action('Rút khiếu nại', () async {
            if (await _confirm(
              'Rút khiếu nại?',
              'Đơn quay lại thời hạn bảo chứng như trước.',
            )) {
              await _run(() => _repo.withdraw(_no), 'Đã rút khiếu nại.');
            }
          }, outlined: true),
        if (c.decisions.isNotEmpty) ...[
          gap,
          JobPanel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Phán quyết', style: workspaceText(13, strong: true)),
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
                      'Bằng chứng',
                      style: workspaceText(13, strong: true),
                    ),
                  ),
                  if (c.open)
                    IconButton(
                      tooltip: 'Thêm bằng chứng',
                      icon: const Icon(Icons.add_rounded),
                      onPressed: _busy ? null : _addEvidence,
                    ),
                ],
              ),
              if (c.evidence.isEmpty)
                Text('Chưa có bằng chứng.', style: workspaceText(11.5)),
              for (final e in c.evidence)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text(
                    '${e.party == c.role
                        ? 'Bạn'
                        : e.party == 'seller'
                        ? 'Người bán'
                        : 'Người mua'}: '
                    '${switch (e.kind) {
                      'text' => e.text,
                      'link' => e.url,
                      _ => '${e.filename}${e.scanStatus == 'clean' ? '' : ' (đang quét)'}',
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
              Text('Trao đổi', style: workspaceText(13, strong: true)),
              if (c.messages.isEmpty)
                Text('Chưa có tin nhắn.', style: workspaceText(11.5)),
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
                          hint: 'Nhắn trong vụ việc',
                        ).copyWith(counterText: ''),
                      ),
                    ),
                    IconButton(
                      tooltip: 'Gửi tin nhắn',
                      icon: const Icon(Icons.send_rounded),
                      onPressed: _busy
                          ? null
                          : () {
                              final body = _message.text.trim();
                              if (body.isEmpty) return;
                              _run(() async {
                                await _repo.message(_no, body);
                                _message.clear();
                              }, 'Đã gửi tin nhắn.');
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
