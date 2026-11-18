import 'package:flutter/material.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';

const _points = [
  (
    'Prova thu thập',
    'Ảnh giấy tờ, ảnh chân dung, họ tên, ngày sinh và số giấy tờ.',
  ),
  (
    'Để làm gì',
    'Xác minh danh tính để phòng chống gian lận và cho phép rút tiền.',
  ),
  (
    'Ai xử lý',
    'Ảnh được mã hoá và chỉ người duyệt được Prova cấp quyền mới xem được. '
        'Mỗi lần xem đều được ghi lại.',
  ),
  (
    'Lưu bao lâu',
    'Ảnh bị xoá ngay sau khi có kết quả duyệt, hoặc sau 30 ngày nếu chưa được '
        'duyệt. Sau đó Prova chỉ giữ họ tên, ngày hết hạn giấy tờ, mã băm của '
        'số giấy tờ và của ảnh.',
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
      appBar: AppBar(title: const Text('Trước khi chụp giấy tờ')),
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
                child: const Text('Không đồng ý'),
              ),
              const SizedBox(height: AppSpacing.sm),
              FilledButton(
                style: style,
                onPressed: () => Navigator.pop(context, true),
                child: const Text('Đồng ý và tiếp tục'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
