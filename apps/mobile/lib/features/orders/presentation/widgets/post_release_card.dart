import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/utils/formatters.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../data/orders_preview.dart';

/// What the buyer of a completed order can still do (ADR-053 D8).
class PostReleaseCard extends StatelessWidget {
  const PostReleaseCard({
    super.key,
    required this.postRelease,
    required this.now,
    required this.onReport,
    required this.onOpenCase,
    required this.onOpenAsset,
  });

  final PostRelease postRelease;
  final DateTime now;
  final VoidCallback onReport, onOpenCase, onOpenAsset;

  static const _violationHint =
      'Nếu có mã độc hoặc vi phạm bản quyền, hãy dùng Báo cáo vi phạm ở trang tài sản.';

  String _claimText(OrderClaim claim) => switch (claim.status) {
    'UPHELD' => 'Được chấp nhận: hoàn ${formatVnd(claim.approvedVnd ?? 0)}.',
    'REJECTED' => 'Yêu cầu báo lỗi sau mua không được chấp nhận.',
    'WITHDRAWN' => 'Bạn đã rút yêu cầu báo lỗi sau mua.',
    _ => 'Yêu cầu báo lỗi sau mua đang được xử lý.',
  };

  String get _blockedText => switch (postRelease.blocked) {
    'RAIL' =>
      'Đơn này không có khoản giữ lại để hoàn nên không báo lỗi sau mua được. $_violationHint',
    'NO_HOLDBACK' =>
      'Đơn này không còn khoản giữ lại nào để hoàn. $_violationHint',
    _ => 'Đã hết thời hạn báo lỗi. $_violationHint',
  };

  @override
  Widget build(BuildContext context) {
    final claim = postRelease.claim;
    final hoursLeft = postRelease.deadline.difference(now).inHours;
    final days = hoursLeft <= 0 ? 0 : (hoursLeft / 24).ceil();
    final (String text, String action, VoidCallback onAction) = claim != null
        ? (_claimText(claim), 'Xem vụ việc', onOpenCase)
        : postRelease.available
        ? (
            'Nếu khi dùng mới phát hiện lỗi, thiếu nội dung hoặc sai mô tả, bạn vẫn báo được tới ${formatDate(postRelease.deadline)} (còn $days ngày), hoàn tối đa ${formatVnd(postRelease.maxAmountVnd)}.',
            'Báo lỗi sau mua',
            onReport,
          )
        : (_blockedText, 'Mở trang tài sản', onOpenAsset);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: AppColors.surface,
        border: Border.all(color: AppColors.border),
        borderRadius: AppRadius.cardMD,
      ),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const AppText.headingSM(
              'Quyền lợi sau mua',
              color: AppColors.textPrimary,
            ),
            const SizedBox(height: AppSpacing.xs),
            AppText.body(text),
            const SizedBox(height: AppSpacing.sm),
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: OutlinedButton(
                onPressed: onAction,
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(44, 44),
                  foregroundColor: AppColors.textPrimary,
                  side: const BorderSide(color: AppColors.border),
                  shape: RoundedRectangleBorder(borderRadius: AppRadius.button),
                ),
                child: Text(action),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
