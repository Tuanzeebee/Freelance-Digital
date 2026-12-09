import 'package:flutter/material.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/config/app_prefs.dart';

List<(String, String)> get _points => [
  (
    tr('Prova thu thập', 'What Prova collects'),
    tr(
      'Ảnh giấy tờ, ảnh chân dung, họ tên, ngày sinh và số giấy tờ.',
      'ID photos, a portrait, full name, date of birth and ID number.',
    ),
  ),
  (
    tr('Để làm gì', 'Why'),
    tr(
      'Xác minh danh tính để phòng chống gian lận và cho phép rút tiền.',
      'To verify identity, prevent fraud and allow payouts.',
    ),
  ),
  (
    tr('Ai xử lý', 'Who handles it'),
    tr(
      'Ảnh được mã hoá và chỉ người duyệt được Prova cấp quyền mới xem được. Mỗi lần xem đều được ghi lại.',
      'Photos are encrypted and only reviewers Prova authorizes can see them. Every view is logged.',
    ),
  ),
  (
    tr('Lưu bao lâu', 'How long it is kept'),
    tr(
      'Ảnh bị xoá ngay sau khi có kết quả duyệt, hoặc sau 30 ngày nếu chưa được duyệt. Sau đó Prova chỉ giữ họ tên, ngày hết hạn giấy tờ, mã băm của số giấy tờ và của ảnh.',
      'Photos are deleted right after the review result, or after 30 days if not reviewed. Then Prova keeps only the name, ID expiry date, and hashes of the ID number and photos.',
    ),
  ),
];

/// True only when the user agreed. Shown before the camera or gallery opens.
Future<bool> confirmKycDisclosure(BuildContext context) async =>
    await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (_) => const KycDisclosureScreen(),
      ),
    ) ??
    false;

class KycDisclosureScreen extends StatelessWidget {
  const KycDisclosureScreen({super.key});

  @override
  Widget build(BuildContext context) {
    // Both answers carry the same weight: declining must be as easy as agreeing.
    final style = FilledButton.styleFrom(
      backgroundColor: AppColors.primary,
      foregroundColor: Colors.white,
      minimumSize: const Size.fromHeight(48),
    );
    return Scaffold(
      appBar: AppBar(
        title: Text(
          tr('Trước khi chụp giấy tờ', 'Before photographing your ID'),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(AppSpacing.xl),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final (title, body) in _points) ...[
                Text(title, style: AppTypography.headingSM),
                const SizedBox(height: AppSpacing.xs),
                Text(body, style: AppTypography.bodyMD),
                const SizedBox(height: AppSpacing.xl),
              ],
              FilledButton(
                style: style,
                onPressed: () => Navigator.pop(context, false),
                child: Text(tr('Không đồng ý', 'Disagree')),
              ),
              const SizedBox(height: AppSpacing.sm),
              FilledButton(
                style: style,
                onPressed: () => Navigator.pop(context, true),
                child: Text(tr('Đồng ý và tiếp tục', 'Agree and continue')),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
