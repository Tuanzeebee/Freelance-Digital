import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_gradients.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/fdasmart_logo.dart';
import '../../../shared/widgets/primary_button.dart';
import 'widgets/nft_pedestal_illustration.dart';
import 'widgets/pagination_dots.dart';

/// Screen 1 — Welcome / Onboarding.
///
/// Layout (top → bottom):
///   1. FDASmart logo + word-mark (large, centered)
///   2. Tagline + Vietnamese description
///   3. 3D NFT pedestal illustration
///   4. Pagination dots
///   5. Primary CTA ("Bắt đầu ngay" → home) + text link ("Đăng nhập")
class OnboardingScreen extends StatelessWidget {
  const OnboardingScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness: Brightness.light,
      ),
      child: Scaffold(
        body: Container(
          decoration: const BoxDecoration(gradient: AppGradients.onboarding),
          child: SafeArea(
            child: LayoutBuilder(
              builder: (BuildContext context, BoxConstraints constraints) {
                return Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.screenH,
                  ),
                  child: Column(
                    children: <Widget>[
                      const SizedBox(height: AppSpacing.x3l),
                      const FdaSmartHeroIcon(size: 88),
                      const SizedBox(height: AppSpacing.xl),
                      const FdaSmartDisplayWordmark(fontSize: 40),
                      const SizedBox(height: AppSpacing.md),
                      Text(
                        'Freelance Digital Assets\nSmart & Secure',
                        textAlign: TextAlign.center,
                        style: AppTypography.bodyLG.copyWith(
                          color: Colors.white.withValues(alpha: 0.92),
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                      const SizedBox(height: AppSpacing.lg),
                      Text(
                        'Nền tảng freelance phi tập trung ứng dụng\n'
                        'AI, Smart Contract và NFT để bảo vệ giá trị\n'
                        'và bản quyền tài sản số.',
                        textAlign: TextAlign.center,
                        style: AppTypography.bodyMD.copyWith(
                          color: AppColors.textOnDarkSub,
                          height: 1.55,
                        ),
                      ),
                      const SizedBox(height: AppSpacing.xl),
                      Expanded(
                        child: Center(
                          child: NftPedestalIllustration(
                            size: constraints.maxWidth * 0.78,
                          ),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.lg),
                      const PaginationDots(count: 3, activeIndex: 0),
                      const SizedBox(height: AppSpacing.xl),
                      PrimaryButton(
                        label: 'Bắt đầu ngay',
                        trailingIcon: Icons.arrow_forward_rounded,
                        onPressed: () => context.go(RouteNames.home),
                      ),
                      const SizedBox(height: AppSpacing.md),
                      TextButton(
                        onPressed: () => context.go(RouteNames.home),
                        style: TextButton.styleFrom(
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 12,
                          ),
                        ),
                        child: Text(
                          'Đăng nhập',
                          style: AppTypography.labelLG.copyWith(
                            color: Colors.white.withValues(alpha: 0.85),
                            fontSize: 14,
                          ),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                    ],
                  ),
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}
