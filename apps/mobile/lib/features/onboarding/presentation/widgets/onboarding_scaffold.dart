import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../shared/widgets/primary_button.dart';
import '../../../../shared/widgets/prova_logo.dart';
import 'onboarding_progress.dart';

/// Shared onboarding chrome with scrollable content and a fixed bottom CTA.
class OnboardingScaffold extends StatelessWidget {
  const OnboardingScaffold(
      {super.key,
      required this.step,
      required this.title,
      required this.description,
      required this.content,
      this.buttonLabel = 'Tiếp tục',
      this.titleFontSize = 28,
      this.descriptionFontSize = 16,
      this.footer,
      required this.onContinue});
  final int step;
  final String title;
  final String description;
  final String buttonLabel;
  final double titleFontSize;
  final double descriptionFontSize;
  final Widget Function(BuildContext, double)? footer;
  final Widget Function(BuildContext context, double scale) content;
  final VoidCallback onContinue;

  @override
  Widget build(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
        value: SystemUiOverlayStyle.dark.copyWith(
          statusBarColor: Colors.transparent,
          systemNavigationBarColor: AppColors.surface,
          systemNavigationBarIconBrightness: Brightness.dark,
        ),
        child: Scaffold(
          backgroundColor: AppColors.surface,
          body: SafeArea(
            minimum: const EdgeInsets.only(top: 4),
            child: LayoutBuilder(builder: (context, constraints) {
              final width = math.min(430.0, constraints.maxWidth);
              final scale = width / 393;
              final textScale = MediaQuery.textScalerOf(context).scale(1);
              return Center(
                child: SizedBox(
                  width: width,
                  child: Padding(
                    padding: EdgeInsets.symmetric(
                        horizontal: AppSpacing.screenH * scale),
                    child: Column(children: [
                      Expanded(
                        child: SingleChildScrollView(
                          padding: EdgeInsets.only(bottom: 8 * scale),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    ProvaHeroIcon(size: 46 * scale),
                                    SizedBox(width: 10 * scale),
                                    Flexible(
                                        child: Text('Prova',
                                            style: AppTypography.displayLarge
                                                .copyWith(
                                                    fontSize: 32 * scale,
                                                    fontWeight:
                                                        FontWeight.w800))),
                                  ]),
                              SizedBox(height: 4 * scale),
                              Text('Decentralized Digital Assets Marketplace',
                                  textAlign: TextAlign.center,
                                  style: AppTypography.bodyMD
                                      .copyWith(fontSize: 12.5 * scale)),
                              SizedBox(height: 12 * scale),
                              OnboardingProgress(step: step),
                              SizedBox(height: 12 * scale),
                              Text(title,
                                  style: AppTypography.headingXL.copyWith(
                                      fontSize: titleFontSize * scale,
                                      height: 1.15,
                                      letterSpacing: -1)),
                              SizedBox(height: 8 * scale),
                              Text(description,
                                  style: AppTypography.bodyLG.copyWith(
                                      fontSize: descriptionFontSize * scale,
                                      height: 1.35,
                                      color: AppColors.textSecondary)),
                              SizedBox(height: 18 * scale),
                              content(context, scale),
                            ],
                          ),
                        ),
                      ),
                      Padding(
                        padding:
                            EdgeInsets.only(top: 2 * scale, bottom: 8 * scale),
                        child: footer?.call(context, scale) ??
                            PrimaryButton(
                              key: const Key('onboarding-continue'),
                              label: buttonLabel,
                              height: math.max(52,
                                  52 * scale * math.max(1, textScale / 1.5)),
                              fontSize: 18 * scale,
                              borderRadius: AppRadius.cardMD,
                              trailingIcon: Icons.arrow_forward_rounded,
                              onPressed: onContinue,
                            ),
                      ),
                    ]),
                  ),
                ),
              );
            }),
          ),
        ),
      );
}
