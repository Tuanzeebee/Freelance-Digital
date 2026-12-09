import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/async_view.dart';
import '../data/report_repository.dart';
import '../../../core/config/app_prefs.dart';

/// Reports a violation on an asset (web `ReportViolationButton`). Errors
/// appear only after the first press of the send button.
class ReportAssetScreen extends ConsumerStatefulWidget {
  const ReportAssetScreen({super.key, required this.assetId});
  final String assetId;

  @override
  ConsumerState<ReportAssetScreen> createState() => _ReportAssetScreenState();
}

class _ReportAssetScreenState extends ConsumerState<ReportAssetScreen> {
  final _url = TextEditingController();
  final _statement = TextEditingController();
  String _type = violationTypes.first.$1;
  bool _holder = false, _goodFaith = false, _tried = false, _sending = false;
  String? _failure;
  ReportReceipt? _receipt;

  @override
  void dispose() {
    _url.dispose();
    _statement.dispose();
    super.dispose();
  }

  ReportInput get _input => ReportInput(
    claimType: _type,
    isRightsHolder: _holder,
    originalUrl: _url.text,
    statement: _statement.text,
    goodFaithAck: _goodFaith,
  );

  int get _count => _statement.text.trim().runes.length;
  bool get _statementBad =>
      _tried && (_count < statementMin || _count > statementMax);
  bool get _urlBad => _tried && !reportUrlValid(_url.text);
  bool get _goodFaithBad => _tried && !_goodFaith;

  Future<void> _send() async {
    setState(() {
      _tried = true;
      _failure = null;
    });
    if (checkReport(_input) != null) return;
    setState(() => _sending = true);
    try {
      final receipt = await ref
          .read(reportRepositoryProvider)
          .submit(widget.assetId, _input);
      if (mounted) setState(() => _receipt = receipt);
    } on Object catch (e) {
      if (mounted) setState(() => _failure = errorText(e));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: AppColors.surface,
    appBar: AppBar(
      backgroundColor: AppColors.surface,
      scrolledUnderElevation: 0,
      title: AppText.headingSM(
        tr('Báo cáo vi phạm', 'Report a violation'),
        color: AppColors.textPrimary,
      ),
    ),
    body: SafeArea(child: _receipt == null ? _form() : _done(_receipt!)),
  );

  Widget _done(ReportReceipt receipt) => Padding(
    padding: const EdgeInsets.all(AppSpacing.screenH),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AppText.headingMD(
          tr('Đã gửi báo cáo', 'Report sent'),
          color: AppColors.textPrimary,
        ),
        const SizedBox(height: AppSpacing.sm),
        AppText.body(
          receipt.caseNo == null
              ? tr(
                  'Prova đã nhận báo cáo và sẽ xem xét.',
                  'Prova received the report and will review it.',
                )
              : tr(
                  'Báo cáo đã được ghi nhận trong vụ ${receipt.caseNo}.',
                  'The report was filed as case ${receipt.caseNo}.',
                ),
        ),
        const SizedBox(height: AppSpacing.lg),
        if (receipt.caseNo case final no?)
          FilledButton(
            onPressed: () => context.pushReplacement(RouteNames.casePath(no)),
            style: _buttonStyle(AppColors.primary),
            child: Text(tr('Xem vụ việc', 'View case')),
          ),
      ],
    ),
  );

  ButtonStyle _buttonStyle(Color color) => FilledButton.styleFrom(
    backgroundColor: color,
    minimumSize: const Size.fromHeight(48),
    textStyle: AppTypography.labelLG,
    shape: RoundedRectangleBorder(borderRadius: AppRadius.button),
  );

  Widget _form() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Expanded(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.screenH,
            AppSpacing.xs,
            AppSpacing.screenH,
            AppSpacing.lg,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AppText.bodySM(
                tr(
                  'Tài sản vẫn được bán trong lúc kiểm duyệt xem xét, trừ khi có căn cứ rõ ràng. Báo cáo sai sự thật có chủ ý sẽ bị ghi lỗi.',
                  'The asset stays on sale while moderators review it, unless there is clear evidence. Knowingly false reports are recorded against you.',
                ),
              ),
              const SizedBox(height: AppSpacing.lg),
              AppText.label(
                tr('Loại vi phạm', 'Violation type'),
                color: AppColors.textPrimary,
              ),
              RadioGroup<String>(
                groupValue: _type,
                onChanged: (v) => setState(() => _type = v ?? _type),
                child: Column(
                  children: [
                    for (final (value, label) in violationTypes)
                      RadioListTile<String>(
                        key: Key('report-type-$value'),
                        value: value,
                        contentPadding: EdgeInsets.zero,
                        title: AppText.body(
                          label,
                          color: AppColors.textPrimary,
                        ),
                      ),
                  ],
                ),
              ),
              CheckboxListTile(
                key: const Key('report-holder'),
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                value: _holder,
                onChanged: (v) => setState(() => _holder = v ?? false),
                title: AppText.body(
                  tr(
                    'Tôi là chủ sở hữu quyền, hoặc được chủ sở hữu uỷ quyền.',
                    'I own the rights, or the owner authorized me.',
                  ),
                  color: AppColors.textPrimary,
                ),
              ),
              const SizedBox(height: AppSpacing.sm),
              AppText.label(
                tr(
                  'Link tới bản gốc (không bắt buộc)',
                  'Link to the original (optional)',
                ),
                color: AppColors.textPrimary,
              ),
              const SizedBox(height: AppSpacing.xs),
              TextField(
                key: const Key('report-url'),
                controller: _url,
                keyboardType: TextInputType.url,
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(
                  hintText: 'https://',
                  errorText: _urlBad
                      ? tr(
                          'Link phải bắt đầu bằng http:// hoặc https://.',
                          'The link must start with http:// or https://.',
                        )
                      : null,
                ),
              ),
              const SizedBox(height: AppSpacing.lg),
              AppText.label(
                tr('Mô tả vi phạm', 'Describe the violation'),
                color: AppColors.textPrimary,
              ),
              const SizedBox(height: AppSpacing.xs),
              TextField(
                key: const Key('report-statement'),
                controller: _statement,
                minLines: 4,
                maxLines: 8,
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(
                  hintText: tr(
                    'Phần nào bị sao chép, từ đâu, và vì sao bạn cho rằng đây là vi phạm.',
                    'What was copied, from where, and why you think it is a violation.',
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.xs),
              AppText.bodySM(
                _statementBad
                    ? tr(
                        'Cần từ $statementMin đến $statementMax ký tự (hiện $_count).',
                        'Needs $statementMin to $statementMax characters (now $_count).',
                      )
                    : '$_count/$statementMax',
                color: _statementBad
                    ? AppColors.error
                    : AppColors.textSecondary,
              ),
              const SizedBox(height: AppSpacing.sm),
              CheckboxListTile(
                key: const Key('report-good-faith'),
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                value: _goodFaith,
                onChanged: (v) => setState(() => _goodFaith = v ?? false),
                title: AppText.body(
                  tr(
                    'Tôi cam kết thông tin trên là trung thực, gửi với thiện chí.',
                    'I confirm the information above is true and sent in good faith.',
                  ),
                  color: AppColors.textPrimary,
                ),
                subtitle: _goodFaithBad
                    ? AppText.bodySM(
                        tr('Cần xác nhận để gửi.', 'Please confirm to send.'),
                        color: AppColors.error,
                      )
                    : null,
              ),
              if (_failure case final failure?)
                AppText.bodySM(failure, color: AppColors.error),
            ],
          ),
        ),
      ),
      Divider(height: 1, color: AppColors.borderSoft),
      Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.screenH,
          AppSpacing.md,
          AppSpacing.screenH,
          AppSpacing.md,
        ),
        child: FilledButton(
          key: const Key('report-send'),
          onPressed: _sending ? null : _send,
          style: _buttonStyle(AppColors.primary),
          child: Text(
            _sending
                ? tr('Đang gửi…', 'Sending…')
                : tr('Gửi báo cáo', 'Send report'),
          ),
        ),
      ),
    ],
  );
}
