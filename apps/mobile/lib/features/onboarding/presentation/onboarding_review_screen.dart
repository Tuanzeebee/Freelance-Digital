import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../shared/widgets/primary_button.dart';
import 'onboarding_draft.dart';
import 'widgets/discovery_source_icon.dart';
import 'widgets/onboarding_scaffold.dart';

enum OnboardingReviewSection { role, source, interest, goal }

class OnboardingReviewScreen extends StatelessWidget {
  const OnboardingReviewScreen(
      {super.key,
      required this.draft,
      required this.onEdit,
      required this.onBack,
      required this.onConfirm});

  final OnboardingDraft draft;
  final ValueChanged<OnboardingReviewSection> onEdit;
  final VoidCallback onBack;
  final VoidCallback onConfirm;

  @override
  Widget build(BuildContext context) => OnboardingScaffold(
        step: 5,
        title: 'Xem lại lựa chọn\ncủa bạn',
        titleFontSize: 25,
        description:
            'Kiểm tra thông tin trước khi hoàn tất\nthiết lập trải nghiệm Prova.',
        descriptionFontSize: 14,
        onContinue: onConfirm,
        content: (context, scale) => Column(children: [
          _tile(
              OnboardingReviewSection.role,
              'Vai trò',
              draft.role.title,
              Icon(draft.role.icon, size: 32 * scale, color: AppColors.primary),
              scale),
          _tile(
              OnboardingReviewSection.source,
              'Kênh biết đến Prova',
              draft.source.label,
              DiscoverySourceIcon(source: draft.source, size: 30 * scale),
              scale),
          _tile(
              OnboardingReviewSection.interest,
              'Lĩnh vực quan tâm',
              draft.interest.label,
              Icon(draft.interest.icon,
                  size: 32 * scale, color: AppColors.primary),
              scale),
          _tile(
              OnboardingReviewSection.goal,
              'Mục tiêu chính',
              draft.goal.label,
              Icon(draft.goal.icon, size: 32 * scale, color: AppColors.primary),
              scale),
        ]),
        footer: (context, scale) {
          final textScale = MediaQuery.textScalerOf(context).scale(1);
          final stacked =
              MediaQuery.sizeOf(context).width < 350 || textScale > 1.3;
          final height = math.max(50.0, 50 * scale * textScale);
          final back = OutlinedButton.icon(
            onPressed: onBack,
            icon: const Icon(Icons.arrow_back_rounded, size: 17),
            label: const Text('Quay lại'),
            style: OutlinedButton.styleFrom(
              foregroundColor: AppColors.primary,
              backgroundColor: AppColors.primary.withValues(alpha: 0.05),
              minimumSize: Size(0, height),
              padding: EdgeInsets.symmetric(horizontal: 12 * scale),
              side: const BorderSide(color: AppColors.borderSoft),
              shape: RoundedRectangleBorder(borderRadius: AppRadius.cardMD),
              textStyle: AppTypography.labelLG.copyWith(fontSize: 13 * scale),
            ),
          );
          final confirm = PrimaryButton(
            label: 'Xác nhận & hoàn tất',
            onPressed: onConfirm,
            trailingIcon: Icons.arrow_forward_rounded,
            borderRadius: AppRadius.cardMD,
            fontSize: 13 * scale,
            height: height,
            wrapLabel: true,
          );
          return stacked
              ? Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [back, const SizedBox(height: 8), confirm])
              : Row(children: [
                  Expanded(child: back),
                  SizedBox(width: 12 * scale),
                  Expanded(flex: 2, child: confirm)
                ]);
        },
      );

  Widget _tile(OnboardingReviewSection section, String label, String value,
          Widget icon, double scale) =>
      Padding(
        padding: EdgeInsets.only(bottom: 12 * scale),
        child: Material(
          color: AppColors.surface,
          shape: RoundedRectangleBorder(
              borderRadius: AppRadius.cardMD,
              side: const BorderSide(color: AppColors.borderSoft)),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            key: Key('review-${section.name}'),
            onTap: () => onEdit(section),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: 72 * scale),
              child: Padding(
                padding: EdgeInsets.symmetric(
                    horizontal: 16 * scale, vertical: 13 * scale),
                child: Row(children: [
                  ExcludeSemantics(
                      child: Container(
                    width: 42 * scale,
                    height: 42 * scale,
                    decoration: BoxDecoration(
                        color: AppColors.primary.withValues(alpha: 0.05),
                        borderRadius: AppRadius.cardSM),
                    child: Center(child: icon),
                  )),
                  SizedBox(width: 12 * scale),
                  Expanded(
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                        Text(label,
                            style: AppTypography.bodyMD
                                .copyWith(fontSize: 12 * scale)),
                        SizedBox(height: 5 * scale),
                        Text(value.replaceAll('\n', ' '),
                            style: AppTypography.bodyLG.copyWith(
                                fontSize: 14 * scale,
                                height: 1.4,
                                fontWeight: FontWeight.w600)),
                      ])),
                  SizedBox(width: 8 * scale),
                  Icon(Icons.chevron_right_rounded,
                      size: 22 * scale, color: AppColors.textSecondary),
                ]),
              ),
            ),
          ),
        ),
      );
}
