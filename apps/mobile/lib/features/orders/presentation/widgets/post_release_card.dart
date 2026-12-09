import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/utils/formatters.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../data/orders_preview.dart';
import '../../../../core/config/app_prefs.dart';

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

  static String get _violationHint => tr(
    'Nếu có mã độc hoặc vi phạm bản quyền, hãy dùng Báo cáo vi phạm ở trang tài sản.',
    'For malware or copyright issues, use Report a violation on the asset page.',
  );

  String _claimText(OrderClaim claim) => switch (claim.status) {
    'UPHELD' => tr(
      'Được chấp nhận: hoàn ${formatVnd(claim.approvedVnd ?? 0)}.',
      'Accepted: ${formatVnd(claim.approvedVnd ?? 0)} refunded.',
    ),
    'REJECTED' => tr(
      'Yêu cầu báo lỗi sau mua không được chấp nhận.',
      'The after-purchase report was not accepted.',
    ),
    'WITHDRAWN' => tr(
      'Bạn đã rút yêu cầu báo lỗi sau mua.',
      'You withdrew the after-purchase report.',
    ),
    _ => tr(
      'Yêu cầu báo lỗi sau mua đang được xử lý.',
      'The after-purchase report is being handled.',
    ),
  };

  String get _blockedText => switch (postRelease.blocked) {
    'RAIL' => tr(
      'Đơn này không có khoản giữ lại để hoàn nên không báo lỗi sau mua được. $_violationHint',
      'This order has no held amount to refund, so it cannot be reported after purchase. $_violationHint',
    ),
    'NO_HOLDBACK' => tr(
      'Đơn này không còn khoản giữ lại nào để hoàn. $_violationHint',
      'This order has no held amount left to refund. $_violationHint',
    ),
    _ => tr(
      'Đã hết thời hạn báo lỗi. $_violationHint',
      'The reporting period is over. $_violationHint',
    ),
  };

  @override
  Widget build(BuildContext context) {
    final claim = postRelease.claim;
    final hoursLeft = postRelease.deadline.difference(now).inHours;
    final days = hoursLeft <= 0 ? 0 : (hoursLeft / 24).ceil();
    final (String text, String action, VoidCallback onAction) = claim != null
        ? (_claimText(claim), tr('Xem vụ việc', 'View case'), onOpenCase)
        : postRelease.available
        ? (
            tr(
              'Nếu khi dùng mới phát hiện lỗi, thiếu nội dung hoặc sai mô tả, bạn vẫn báo được tới ${formatDate(postRelease.deadline)} (còn $days ngày), hoàn tối đa ${formatVnd(postRelease.maxAmountVnd)}.',
              'If you find a bug, missing content or a wrong description while using it, you can still report it until ${formatDate(postRelease.deadline)} ($days days left), for a refund of up to ${formatVnd(postRelease.maxAmountVnd)}.',
            ),
            tr('Báo lỗi sau mua', 'Report after purchase'),
            onReport,
          )
        : (
            _blockedText,
            tr('Mở trang tài sản', 'Open asset page'),
            onOpenAsset,
          );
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
            AppText.headingSM(
              tr('Quyền lợi sau mua', 'After-purchase protection'),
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
                  side: BorderSide(color: AppColors.border),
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
