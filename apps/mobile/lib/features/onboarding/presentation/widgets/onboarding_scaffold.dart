import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_gradients.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../shared/widgets/primary_button.dart';
import '../../../../shared/widgets/prova_logo.dart';
import 'onboarding_progress.dart';
import '../../../../core/config/app_prefs.dart';

/// Shared onboarding chrome with scrollable content and a fixed bottom CTA.
class OnboardingScaffold extends StatelessWidget {
  const OnboardingScaffold({
    super.key,
    required this.step,
    required this.title,
    required this.description,
    required this.content,
    this.buttonLabel,
    this.illustration,
    this.footer,
    required this.onContinue,
  });

  final int step;
  final String title;
  final String description;
  final String? buttonLabel; // null: Tiếp tục / Continue
  final Widget? illustration;
  final Widget Function(BuildContext, double)? footer;
  final Widget Function(BuildContext context, double scale) content;
  final VoidCallback? onContinue;

  @override
  Widget build(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
    value: AppColors.statusBarStyle.copyWith(
      statusBarColor: Colors.transparent,
      systemNavigationBarColor: AppColors.surface,
      systemNavigationBarIconBrightness: Brightness.dark,
    ),
    child: Scaffold(
      body: GestureDetector(
        // Swipe left = Continue, swipe right = back. The review step has
        // its own footer, so a swipe never confirms it.
        onHorizontalDragEnd: (details) {
          final v = details.primaryVelocity ?? 0;
          if (v < -_swipeVelocity && footer == null) onContinue?.call();
          if (v > _swipeVelocity) Navigator.of(context).maybePop();
        },
        child: DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: const Alignment(-0.7, -0.35),
              end: Alignment.bottomRight,
              colors: [
                AppColors.surface,
                Color.alphaBlend(
                  AppColors.secondary.withValues(alpha: 0.075),
                  AppColors.surface,
                ),
              ],
            ),
          ),
          child: Stack(
            children: [
              const Positioned(
                top: -144,
                right: -87,
                child: _BackgroundOrb(width: 315, height: 274, alpha: 0.055),
              ),
              const Positioned(
                top: -115,
                right: -145,
                child: _BackgroundOrb(width: 294, height: 274, alpha: 0.055),
              ),
              const Positioned(
                bottom: -148,
                left: -102,
                child: _BackgroundOrb(width: 282, height: 252, alpha: 0.045),
              ),
              SafeArea(
                minimum: const EdgeInsets.only(top: 4),
                child: LayoutBuilder(
                  builder: (context, constraints) {
                    final width = math.min(430.0, constraints.maxWidth);
                    final scale = width / 393;
                    final textScale = MediaQuery.textScalerOf(context).scale(1);
                    final showArt =
                        illustration != null &&
                        width >= 360 &&
                        textScale <= 1.15;
                    final compact = constraints.maxHeight < 680;
                    return Center(
                      child: SizedBox(
                        width: width,
                        child: Padding(
                          padding: EdgeInsets.symmetric(
                            horizontal: AppSpacing.screenH * scale,
                          ),
                          child: Column(
                            children: [
                              Expanded(
                                child: SingleChildScrollView(
                                  padding: EdgeInsets.only(
                                    top: (compact ? 5 : 14) * scale,
                                    bottom: 8 * scale,
                                  ),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.stretch,
                                    children: [
                                      Row(
                                        children: [
                                          ProvaHeroIcon(size: 44 * scale),
                                          SizedBox(width: 8 * scale),
                                          const Expanded(child: _BrandLabel()),
                                        ],
                                      ),
                                      SizedBox(
                                        height: (compact ? 18 : 30) * scale,
                                      ),
                                      OnboardingProgress(step: step),
                                      SizedBox(
                                        height: (compact ? 18 : 29) * scale,
                                      ),
                                      Row(
                                        children: [
                                          Expanded(
                                            child: Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.start,
                                              children: [
                                                Text(
                                                  title,
                                                  style: AppTypography
                                                      .displayLarge
                                                      .copyWith(height: 1.1),
                                                ),
                                                const SizedBox(height: 8),
                                                Text(
                                                  description,
                                                  style: AppTypography.bodyMD
                                                      .copyWith(height: 1.4),
                                                ),
                                              ],
                                            ),
                                          ),
                                          if (showArt)
                                            SizedBox(
                                              width: 109 * scale,
                                              child: illustration,
                                            ),
                                        ],
                                      ),
                                      SizedBox(
                                        height: (compact ? 16 : 26) * scale,
                                      ),
                                      content(context, scale),
                                    ],
                                  ),
                                ),
                              ),
                              Padding(
                                padding: EdgeInsets.only(
                                  top: 5 * scale,
                                  bottom: 8 * scale,
                                ),
                                child:
                                    footer?.call(context, scale) ??
                                    Opacity(
                                      opacity: onContinue == null ? 0.45 : 1,
                                      child: PrimaryButton(
                                        key: const Key('onboarding-continue'),
                                        label:
                                            buttonLabel ??
                                            tr('Tiếp tục', 'Continue'),
                                        height: math.max(
                                          48,
                                          48 * scale * textScale,
                                        ),
                                        fontSize: 17,
                                        borderRadius: AppRadius.cardMD,
                                        gradient: AppGradients.onboardingAction,
                                        onPressed: onContinue,
                                      ),
                                    ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

const double _swipeVelocity = 250;

class _BrandLabel extends StatelessWidget {
  const _BrandLabel();

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text('Prova', style: AppTypography.displayLarge.copyWith(height: 1)),
      const SizedBox(height: 3),
      Text(
        'Decentralized Digital Assets Marketplace',
        style: AppTypography.bodySM,
      ),
    ],
  );
}

class _BackgroundOrb extends StatelessWidget {
  const _BackgroundOrb({
    required this.width,
    required this.height,
    required this.alpha,
  });

  final double width;
  final double height;
  final double alpha;

  @override
  Widget build(BuildContext context) => Container(
    width: width,
    height: height,
    decoration: BoxDecoration(
      color: AppColors.secondary.withValues(alpha: alpha),
      borderRadius: BorderRadius.all(Radius.elliptical(width / 2, height / 2)),
    ),
  );
}
