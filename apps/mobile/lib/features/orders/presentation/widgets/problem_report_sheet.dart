import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/utils/formatters.dart';
import '../../../../shared/media/open_file.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../../../shared/widgets/async_view.dart';
import '../../../cases/providers/cases_providers.dart';
import '../../data/orders_preview.dart';
import '../../data/orders_store.dart';
import '../../data/problem_report.dart';
import '../../../../core/config/app_prefs.dart';

/// Reports a problem with an order: a dispute while the order is being
/// checked, a post-release claim after it ([claim] set). Returns the case
/// number to open, when there is one (ADR-053 D7).
Future<String?> showProblemReportSheet(
  BuildContext context, {
  required Order order,
  required OrdersStore orders,
  PostRelease? claim,
  Duration pollEvery = const Duration(seconds: 1),
}) => showModalBottomSheet<String>(
  context: context,
  isScrollControlled: true,
  showDragHandle: true,
  enableDrag: false,
  useSafeArea: true,
  backgroundColor: AppColors.surface,
  builder: (_) => ProblemReportSheet(
    order: order,
    orders: orders,
    claim: claim,
    pollEvery: pollEvery,
  ),
);

enum _Upload {
  waiting('Đang chờ', 'Waiting'),
  uploading('Đang tải lên', 'Uploading'),
  done('Đã tải lên', 'Uploaded'),
  failed('Chưa tải lên được', 'Upload failed');

  const _Upload(this._label, [this._labelEn]);
  final String _label;
  final String? _labelEn;
  String get label => _labelEn == null ? _label : tr(_label, _labelEn);
}

class ProblemReportSheet extends ConsumerStatefulWidget {
  const ProblemReportSheet({
    super.key,
    required this.order,
    required this.orders,
    this.claim,
    this.pollEvery = const Duration(seconds: 1),
  });

  final Order order;
  final OrdersStore orders;
  final PostRelease? claim;
  final Duration pollEvery;

  @override
  ConsumerState<ProblemReportSheet> createState() => _ProblemReportSheetState();
}

class _ProblemReportSheetState extends ConsumerState<ProblemReportSheet> {
  final _reason = TextEditingController();
  late final _amount = TextEditingController(
    text: widget.claim == null ? '' : '${widget.claim!.maxAmountVnd}',
  );
  final _files = <PickedFile>[];
  final _uploads = <int, _Upload>{};

  int _step = 0;
  String? _category;
  bool _understood = false;
  bool _sending = false;
  bool _sent = false;
  String? _error, _fileError, _caseNo;

  bool get _isClaim => widget.claim != null;
  String get _kind => _isClaim ? 'post_release' : 'order_dispute';
  int? get _requested =>
      _isClaim ? parseClaimAmount(_amount.text, widget.claim!.maxAmountVnd) : 0;
  bool get _dirty =>
      _category != null || _reason.text.isNotEmpty || _files.isNotEmpty;

  bool get _canContinue => switch (_step) {
    0 => _category != null,
    1 => reasonValid(_reason.text),
    _ => _understood && _requested != null && !_sending && !_sent,
  };

  @override
  void dispose() {
    _reason.dispose();
    _amount.dispose();
    super.dispose();
  }

  Future<void> _addFiles() async {
    final picked = await ref.read(pickFilesProvider)(
      extensions: evidenceExtensions,
    );
    if (picked.isEmpty || !mounted) return;
    final next = [..._files, ...picked];
    final problem = checkEvidence(next);
    setState(() {
      _fileError = problem?.message;
      if (problem == null) {
        _files
          ..clear()
          ..addAll(next);
      }
    });
  }

  Future<void> _submit() async {
    setState(() {
      _sending = true;
      _error = null;
    });
    final reason = _reason.text.trim();
    try {
      if (_isClaim) {
        await widget.orders.claim(
          widget.order,
          category: _category!,
          reason: reason,
          requestedVnd: _requested!,
        );
      } else {
        await widget.orders.dispute(
          widget.order,
          category: _category!,
          reason: reason,
        );
      }
    } on Object catch (e) {
      if (mounted) {
        setState(() {
          _sending = false;
          _error = errorText(e);
        });
      }
      return;
    }
    // The report is in from here on: a file problem must not undo it.
    if (mounted) setState(() => _sent = true);
    final failed = await _sendEvidence();
    if (!mounted) return;
    if (failed == 0 && _caseNo != null) {
      Navigator.pop(context, _caseNo);
      return;
    }
    setState(() => _sending = false);
  }

  Future<int> _sendEvidence() async {
    for (var i = 0; i < _files.length; i++) {
      _uploads[i] = _Upload.waiting;
    }
    if (mounted) setState(() {});
    final no = await waitForCase(
      widget.orders,
      widget.order,
      _kind,
      every: widget.pollEvery,
    );
    if (!mounted) return _files.length;
    _caseNo = no;
    if (no == null) {
      setState(() {
        for (var i = 0; i < _files.length; i++) {
          _uploads[i] = _Upload.failed;
        }
      });
      return _files.length;
    }
    final repo = ref.read(casesRepositoryProvider);
    var failed = 0;
    for (var i = 0; i < _files.length; i++) {
      setState(() => _uploads[i] = _Upload.uploading);
      try {
        await repo.evidenceFile(no, _files[i].name, _files[i].bytes);
        if (mounted) setState(() => _uploads[i] = _Upload.done);
      } on Object {
        failed++;
        if (mounted) setState(() => _uploads[i] = _Upload.failed);
      }
      if (!mounted) return failed;
    }
    return failed;
  }

  Future<void> _leave() async {
    if (_sending) return;
    if (_sent) {
      Navigator.pop(context, _caseNo);
      return;
    }
    if (!_dirty) {
      Navigator.pop(context);
      return;
    }
    final discard = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(tr('Bỏ báo cáo này?', 'Discard this report?')),
        content: Text(
          tr(
            'Nội dung bạn đã nhập sẽ không được lưu.',
            'What you entered will not be saved.',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog, false),
            child: Text(tr('Tiếp tục nhập', 'Keep editing')),
          ),
          TextButton(
            onPressed: () => Navigator.pop(dialog, true),
            child: Text(tr('Bỏ', 'Discard')),
          ),
        ],
      ),
    );
    if (discard == true && mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _leave();
      },
      child: SizedBox(
        height: media.size.height * .9,
        child: Padding(
          padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _header(),
              Expanded(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(
                    AppSpacing.screenH,
                    AppSpacing.md,
                    AppSpacing.screenH,
                    AppSpacing.lg,
                  ),
                  child: switch (_step) {
                    0 => _problemStep(),
                    1 => _describeStep(),
                    _ => _reviewStep(),
                  },
                ),
              ),
              Divider(height: 1, color: AppColors.borderSoft),
              SafeArea(top: false, child: _footer()),
            ],
          ),
        ),
      ),
    );
  }

  Widget _header() => Padding(
    padding: const EdgeInsets.fromLTRB(AppSpacing.screenH, 0, 8, 0),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: AppText.headingMD(
                _isClaim
                    ? tr('Báo lỗi sau mua', 'Report after purchase')
                    : tr('Báo vấn đề', 'Report a problem'),
                color: AppColors.textPrimary,
              ),
            ),
            IconButton(
              tooltip: tr('Đóng', 'Close'),
              constraints: const BoxConstraints.tightFor(width: 44, height: 44),
              onPressed: _sending ? null : _leave,
              icon: const Icon(Icons.close_rounded),
            ),
          ],
        ),
        Padding(
          padding: const EdgeInsets.only(right: 12),
          child: Row(
            children: [
              AppText.labelSM(
                tr('Bước ${_step + 1}/3', 'Step ${_step + 1}/3'),
                color: AppColors.textSecondary,
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: ClipRRect(
                  borderRadius: AppRadius.button,
                  child: LinearProgressIndicator(
                    value: (_step + 1) / 3,
                    minHeight: 4,
                    color: AppColors.primary,
                    backgroundColor: AppColors.borderSoft,
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    ),
  );

  Widget _problemStep() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      DecoratedBox(
        decoration: BoxDecoration(
          color: AppColors.warning.withValues(alpha: .1),
          borderRadius: AppRadius.cardSM,
        ),
        child: ExpansionTile(
          initiallyExpanded: true,
          shape: const Border(),
          collapsedShape: const Border(),
          tilePadding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
          childrenPadding: const EdgeInsets.fromLTRB(
            AppSpacing.md,
            0,
            AppSpacing.md,
            AppSpacing.md,
          ),
          expandedCrossAxisAlignment: CrossAxisAlignment.start,
          title: AppText.label(
            tr('Khiếu nại dùng khi nào', 'When to file a claim'),
            color: AppColors.textPrimary,
          ),
          children: [
            AppText.bodySM(
              tr(
                'Được khiếu nại: gói không đúng mô tả hoặc bản xem trước, không chạy được, thiếu file, file hỏng, chứa mã độc, sai giấy phép.',
                'You can claim when the package does not match the description or preview, does not run, is missing files, has broken files, contains malware or has the wrong license.',
              ),
              color: AppColors.textPrimary,
            ),
            const SizedBox(height: AppSpacing.xs),
            AppText.bodySM(
              tr(
                'Không phải lý do khiếu nại: đổi ý, không hợp sở thích, đã dùng xong không cần nữa. Khiếu nại không có căn cứ có thể bị ghi lỗi.',
                'Not a reason to claim: changing your mind, not liking it, or no longer needing it. Claims without grounds can be recorded against you.',
              ),
              color: AppColors.textPrimary,
            ),
            if (_isClaim) ...[
              const SizedBox(height: AppSpacing.xs),
              AppText.bodySM(
                tr(
                  'Đơn đã hoàn tất nên tiền đã chuyển cho người bán. Prova chỉ hoàn được từ phần còn giữ lại của người bán; người bán cũng có thể đề nghị sửa lỗi.',
                  'The order is complete, so the money went to the seller. Prova can only refund from the part still held; the seller can also offer a fix.',
                ),
                color: AppColors.textPrimary,
              ),
            ],
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      AppText.label(
        tr('Vấn đề thuộc loại nào', 'What kind of problem'),
        color: AppColors.textPrimary,
      ),
      RadioGroup<String>(
        groupValue: _category,
        onChanged: (value) => setState(() => _category = value),
        child: Column(
          children: [
            for (final (value, label) in disputeCategories)
              RadioListTile<String>(
                key: Key('problem-category-$value'),
                value: value,
                contentPadding: EdgeInsets.zero,
                title: AppText.body(label, color: AppColors.textPrimary),
              ),
          ],
        ),
      ),
    ],
  );

  Widget _describeStep() {
    final n = reasonLength(_reason.text);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AppText.label(
          tr(
            'Mô tả vấn đề với gói đã nhận',
            'Describe the problem with the package',
          ),
          color: AppColors.textPrimary,
        ),
        const SizedBox(height: AppSpacing.sm),
        TextField(
          key: const Key('problem-reason'),
          controller: _reason,
          minLines: 4,
          maxLines: 8,
          maxLength: reasonMax + 100,
          buildCounter:
              (_, {required currentLength, required isFocused, maxLength}) =>
                  null,
          onChanged: (_) => setState(() {}),
          decoration: InputDecoration(
            hintText: _isClaim
                ? tr(
                    'Lỗi gì, các bước để gặp lại lỗi, và bạn mong đợi kết quả nào.',
                    'What is wrong, the steps to see it again, and what you expected.',
                  )
                : tr(
                    'Ví dụ: file nào lỗi, bước nào không chạy, khác mô tả ở điểm nào.',
                    'For example: which file is broken, which step fails, how it differs from the description.',
                  ),
          ),
        ),
        const SizedBox(height: AppSpacing.xs),
        AppText.bodySM(
          n < reasonMin
              ? tr(
                  'Tối thiểu $reasonMin ký tự (hiện $n).',
                  'At least $reasonMin characters (now $n).',
                )
              : '$n/$reasonMax',
          color: n > reasonMax ? AppColors.error : AppColors.textSecondary,
        ),
        const SizedBox(height: AppSpacing.lg),
        AppText.label(
          tr('Bằng chứng (không bắt buộc)', 'Evidence (optional)'),
          color: AppColors.textPrimary,
        ),
        const SizedBox(height: AppSpacing.xs),
        AppText.bodySM(
          tr(
            'Ảnh lỗi, video, log, hoặc ảnh chụp đoạn tin nhắn nếu người bán không trả lời hay không xử lý. Tối đa $maxEvidenceFiles tệp, mỗi tệp 50 MB.',
            'Screenshots, videos, logs, or a screenshot of the chat if the seller did not reply or fix it. Up to $maxEvidenceFiles files, 50 MB each.',
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: OutlinedButton.icon(
            onPressed: _addFiles,
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(44, 44),
              foregroundColor: AppColors.textPrimary,
              side: BorderSide(color: AppColors.border),
              shape: RoundedRectangleBorder(borderRadius: AppRadius.button),
            ),
            icon: const Icon(Icons.attach_file_rounded, size: 18),
            label: Text(tr('Thêm bằng chứng', 'Add evidence')),
          ),
        ),
        if (_fileError case final error?)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.sm),
            child: AppText.bodySM(error, color: AppColors.error),
          ),
        const SizedBox(height: AppSpacing.sm),
        ..._fileRows(),
      ],
    );
  }

  List<Widget> _fileRows() => [
    for (final (i, file) in _files.indexed)
      Padding(
        padding: const EdgeInsets.only(bottom: AppSpacing.xs),
        child: _EvidenceRow(
          file: file,
          status: _uploads[i]?.label,
          failed: _uploads[i] == _Upload.failed,
          onRemove: _sending || _sent
              ? null
              : () => setState(() {
                  _files.removeAt(i);
                  _fileError = null;
                }),
        ),
      ),
  ];

  Widget _reviewStep() {
    final label = disputeCategories.firstWhere((c) => c.$1 == _category).$2;
    final claim = widget.claim;
    final failed = _uploads.values.any((u) => u == _Upload.failed);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AppText.label(
          tr('Loại vấn đề', 'Problem type'),
          color: AppColors.textSecondary,
        ),
        const SizedBox(height: 2),
        AppText.body(label, color: AppColors.textPrimary),
        const SizedBox(height: AppSpacing.md),
        AppText.label(
          tr('Mô tả', 'Description'),
          color: AppColors.textSecondary,
        ),
        const SizedBox(height: 2),
        AppText.body(_reason.text.trim(), color: AppColors.textPrimary),
        if (_files.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.md),
          AppText.label(
            tr(
              'Bằng chứng (${_files.length} tệp)',
              'Evidence (${_files.length} files)',
            ),
            color: AppColors.textSecondary,
          ),
          const SizedBox(height: AppSpacing.xs),
          ..._fileRows(),
        ],
        if (claim != null) ...[
          const SizedBox(height: AppSpacing.md),
          AppText.label(
            tr('Số tiền muốn được hoàn', 'Amount to refund'),
            color: AppColors.textPrimary,
          ),
          const SizedBox(height: AppSpacing.sm),
          TextField(
            key: const Key('problem-amount'),
            controller: _amount,
            enabled: !_sending && !_sent,
            keyboardType: TextInputType.number,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            onChanged: (_) => setState(() {}),
            decoration: const InputDecoration(
              suffixText: 'đ', // vi-only: currency sign
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          AppText.bodySM(
            tr(
              'Tối đa ${formatVnd(claim.maxAmountVnd)}. Kiểm duyệt viên quyết số tiền cuối cùng.',
              'Up to ${formatVnd(claim.maxAmountVnd)}. A moderator decides the final amount.',
            ),
            color: _requested == null
                ? AppColors.error
                : AppColors.textSecondary,
          ),
        ],
        const SizedBox(height: AppSpacing.sm),
        CheckboxListTile(
          key: const Key('problem-understood'),
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          value: _understood,
          onChanged: _sending || _sent
              ? null
              : (v) => setState(() => _understood = v ?? false),
          title: AppText.body(
            tr(
              'Tôi hiểu khiếu nại chỉ dành cho vấn đề với gói đã nhận.',
              'I understand claims are only for problems with the package I received.',
            ),
            color: AppColors.textPrimary,
          ),
        ),
        if (_error case final error?)
          AppText.bodySM(error, color: AppColors.error),
        if (_sent && !_sending)
          AppText.bodySM(
            failed || _caseNo == null
                ? tr(
                    'Đã gửi báo cáo, nhưng có tệp chưa tải lên được. Nộp lại ở trang vụ việc.',
                    'Report sent, but some files did not upload. Add them again on the case page.',
                  )
                : tr('Đã gửi báo cáo.', 'Report sent.'),
            color: AppColors.textPrimary,
            weight: FontWeight.w600,
          ),
      ],
    );
  }

  Widget _footer() {
    final last = _step == 2;
    final ButtonStyle shape = FilledButton.styleFrom(
      minimumSize: const Size.fromHeight(48),
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm),
      textStyle: AppTypography.labelLG,
      shape: RoundedRectangleBorder(borderRadius: AppRadius.button),
    );
    final Widget primary = _sent && !_sending
        ? FilledButton(
            key: const Key('problem-done'),
            onPressed: _leave,
            style: shape.copyWith(
              backgroundColor: const WidgetStatePropertyAll(AppColors.primary),
            ),
            child: Text(
              _caseNo == null
                  ? tr('Đóng', 'Close')
                  : tr('Mở vụ việc', 'Open case'),
            ),
          )
        : FilledButton(
            key: Key(last ? 'problem-submit' : 'problem-next'),
            onPressed: !_canContinue
                ? null
                : last
                ? _submit
                : () => setState(() => _step++),
            style: last
                ? FilledButton.styleFrom(
                    backgroundColor: AppColors.error,
                    minimumSize: const Size.fromHeight(48),
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.sm,
                    ),
                    textStyle: AppTypography.labelLG,
                    shape: RoundedRectangleBorder(
                      borderRadius: AppRadius.button,
                    ),
                  )
                : FilledButton.styleFrom(
                    backgroundColor: AppColors.primary,
                    minimumSize: const Size.fromHeight(48),
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.sm,
                    ),
                    textStyle: AppTypography.labelLG,
                    shape: RoundedRectangleBorder(
                      borderRadius: AppRadius.button,
                    ),
                  ),
            child: Text(
              _sending
                  ? tr('Đang gửi…', 'Sending…')
                  : !last
                  ? tr('Tiếp tục', 'Continue')
                  : _isClaim
                  ? tr('Gửi báo lỗi', 'Send report')
                  : tr('Gửi khiếu nại', 'Send claim'),
              textAlign: TextAlign.center,
            ),
          );
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.md,
        AppSpacing.lg,
        AppSpacing.md,
      ),
      child: Row(
        children: [
          if (_step > 0 && !_sent) ...[
            Expanded(
              flex: 2,
              child: OutlinedButton(
                onPressed: _sending ? null : () => setState(() => _step--),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.sm,
                  ),
                  foregroundColor: AppColors.textPrimary,
                  side: BorderSide(color: AppColors.border),
                  textStyle: AppTypography.labelLG,
                  shape: RoundedRectangleBorder(borderRadius: AppRadius.button),
                ),
                child: Text(tr('Quay lại', 'Back')),
              ),
            ),
            const SizedBox(width: AppSpacing.sm),
          ],
          Expanded(flex: 3, child: primary),
        ],
      ),
    );
  }
}

class _EvidenceRow extends StatelessWidget {
  const _EvidenceRow({
    required this.file,
    required this.status,
    required this.failed,
    required this.onRemove,
  });

  final PickedFile file;
  final String? status;
  final bool failed;
  final VoidCallback? onRemove;

  static String _size(int bytes) => bytes < 1 << 20
      ? '${(bytes / 1024).ceil()} KB'
      : '${(bytes / (1 << 20)).toStringAsFixed(1)} MB';

  @override
  Widget build(BuildContext context) {
    final image = const [
      'png',
      'jpg',
      'jpeg',
      'gif',
      'webp',
    ].contains(fileExtension(file.name));
    return DecoratedBox(
      decoration: BoxDecoration(
        color: AppColors.surfaceSecondary,
        borderRadius: AppRadius.cardSM,
      ),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.xs),
        child: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(AppRadius.sm),
              child: SizedBox.square(
                dimension: 36,
                child: image
                    ? Image.memory(
                        file.bytes,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) =>
                            const Icon(Icons.image_outlined, size: 18),
                      )
                    : Icon(
                        Icons.description_outlined,
                        size: 18,
                        color: AppColors.textSecondary,
                      ),
              ),
            ),
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  AppText.label(
                    file.name,
                    color: AppColors.textPrimary,
                    maxLines: 1,
                  ),
                  AppText.bodySM(
                    status ?? _size(file.bytes.length),
                    color: failed ? AppColors.error : AppColors.textSecondary,
                  ),
                ],
              ),
            ),
            if (status == null)
              IconButton(
                tooltip: tr('Bỏ ${file.name}', 'Remove ${file.name}'),
                constraints: const BoxConstraints.tightFor(
                  width: 44,
                  height: 44,
                ),
                onPressed: onRemove,
                icon: const Icon(Icons.close_rounded, size: 18),
              ),
          ],
        ),
      ),
    );
  }
}
