import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_gradients.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../shared/widgets/primary_button.dart';
import 'onboarding_draft.dart';
import 'widgets/discovery_source_card.dart';
import 'widgets/onboarding_icon_tile.dart';
import 'widgets/onboarding_scaffold.dart';

enum OnboardingReviewSection { role, source, interest, goal }

class OnboardingReviewScreen extends StatelessWidget {
  const OnboardingReviewScreen({
    super.key,
    required this.draft,
    required this.onEdit,
    required this.onBack,
    required this.onConfirm,
  });

  final OnboardingDraft draft;
  final ValueChanged<OnboardingReviewSection> onEdit;
  final VoidCallback onBack;
  final VoidCallback onConfirm;

  @override
  Widget build(BuildContext context) => OnboardingScaffold(
    step: 5,
    title: 'Xem lại lựa chọn của bạn',
    description:
        'Kiểm tra thông tin trước khi hoàn tất thiết lập trải nghiệm Prova.',
    illustration: Image.asset(
      'assets/images/onboarding/review.png',
      excludeFromSemantics: true,
    ),
    onContinue: onConfirm,
    content: (context, scale) => Column(
      children: [
        _tile(
          OnboardingReviewSection.role,
          'Vai trò',
          draft.role!.title,
          OnboardingGlyph.user,
          scale,
        ),
        _tile(
          OnboardingReviewSection.source,
          'Kênh biết đến Prova',
          draft.source!.label,
          draft.source == DiscoverySource.youtube
              ? OnboardingGlyph.video
              : OnboardingGlyph.share,
          scale,
        ),
        _tile(
          OnboardingReviewSection.interest,
          'Lĩnh vực quan tâm',
          draft.interests
              .map((interest) => interest.label.replaceAll('\n', ' '))
              .join('\n'),
          draft.interests.first.icon,
          scale,
        ),
        _tile(
          OnboardingReviewSection.goal,
          'Mục tiêu chính',
          draft.goal!.label.replaceAll('\n', ' '),
          draft.goal!.icon,
          scale,
        ),
      ],
    ),
    footer: (context, scale) {
      final textScale = MediaQuery.textScalerOf(context).scale(1);
      final stacked = MediaQuery.sizeOf(context).width < 360 || textScale > 1.3;
      final height = math.max(48.0, 48 * scale * textScale);
      final back = OutlinedButton.icon(
        onPressed: onBack,
        icon: const Icon(Icons.arrow_back_rounded, size: 18),
        label: const Text('Quay lại'),
        style: OutlinedButton.styleFrom(
          foregroundColor: AppColors.primary,
          minimumSize: Size(0, height),
          padding: EdgeInsets.symmetric(horizontal: 12 * scale),
          side: const BorderSide(color: AppColors.primary, width: 1.3),
          shape: RoundedRectangleBorder(borderRadius: AppRadius.cardMD),
          textStyle: AppTypography.labelLG,
        ),
      );
      final confirm = PrimaryButton(
        label: 'Xác nhận & hoàn tất',
        onPressed: onConfirm,
        trailingIcon: Icons.arrow_forward_rounded,
        borderRadius: AppRadius.cardMD,
        gradient: AppGradients.onboardingAction,
        fontSize: 14,
        height: height,
        wrapLabel: true,
      );
      return stacked
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [back, const SizedBox(height: 8), confirm],
            )
          : Row(
              children: [
                Expanded(flex: 38, child: back),
                SizedBox(width: 8 * scale),
                Expanded(flex: 62, child: confirm),
              ],
            );
    },
  );

  Widget _tile(
    OnboardingReviewSection section,
    String label,
    String value,
    OnboardingGlyph icon,
    double scale,
  ) => Padding(
    padding: EdgeInsets.only(bottom: 11 * scale),
    child: Material(
      color: AppColors.surface.withValues(alpha: 0.63),
      shape: RoundedRectangleBorder(
        borderRadius: AppRadius.cardMD,
        side: BorderSide(
          color: Color.alphaBlend(
            AppColors.primary.withValues(alpha: 0.08),
            AppColors.border,
          ),
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        key: Key('review-${section.name}'),
        onTap: () => onEdit(section),
        child: ConstrainedBox(
          constraints: BoxConstraints(minHeight: 82 * scale),
          child: Padding(
            padding: EdgeInsets.symmetric(
              horizontal: 15 * scale,
              vertical: 12 * scale,
            ),
            child: Row(
              children: [
                OnboardingIconTile(
                  size: 53 * scale,
                  child: icon.image(31 * scale, AppColors.textPrimary),
                ),
                SizedBox(width: 15 * scale),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        label,
                        style: AppTypography.headingMD.copyWith(
                          height: 1.2,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 5),
                      Text(
                        value,
                        style: AppTypography.bodyLG.copyWith(
                          height: 1.3,
                          color: AppColors.textSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
                SizedBox(width: 6 * scale),
                Icon(
                  Icons.chevron_right_rounded,
                  size: 20 * scale,
                  color: AppColors.textPrimary,
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
