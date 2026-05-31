import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_gradients.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/design_scale.dart';
import '../../../shared/widgets/fdasmart_logo.dart';
import '../../../shared/widgets/mock_status_bar.dart';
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
          child: Stack(
            children: <Widget>[
              const MockStatusBar(light: true),
              Positioned(
                left: 0,
                right: 0,
                top: context.sy(106),
                child: Center(child: FdaSmartHeroIcon(size: context.ss(94))),
              ),
              Positioned(
                left: 0,
                right: 0,
                top: context.sy(223),
                child: Center(
                    child: FdaSmartDisplayWordmark(fontSize: context.ss(44))),
              ),
              Positioned(
                left: context.sx(32),
                right: context.sx(32),
                top: context.sy(284),
                child: Text(
                  'Freelance Digital Assets\nSmart & Secure',
                  textAlign: TextAlign.center,
                  style: AppTypography.bodyLG.copyWith(
                    color: Colors.white.withValues(alpha: 0.94),
                    fontSize: context.ss(16),
                    height: 1.45,
                    fontWeight: FontWeight.w400,
                  ),
                ),
              ),
              Positioned(
                left: context.sx(42),
                right: context.sx(42),
                top: context.sy(348),
                child: Text(
                  'Nền tảng freelance phi tập trung ứng dụng\n'
                  'AI, Smart Contract và NFT để bảo vệ giá trị\n'
                  'và bản quyền tài sản số.',
                  textAlign: TextAlign.center,
                  style: AppTypography.bodyMD.copyWith(
                    color: AppColors.textSecondaryDark,
                    fontSize: context.ss(14),
                    height: 1.55,
                  ),
                ),
              ),
              Positioned(
                left: context.sx(31),
                right: context.sx(31),
                top: context.sy(432),
                height: context.sy(250),
                child: NftPedestalIllustration(size: context.sx(331)),
              ),
              Positioned(
                left: 0,
                right: 0,
                top: context.sy(690),
                child: const Center(
                    child: PaginationDots(count: 4, activeIndex: 0)),
              ),
              Positioned(
                left: context.sx(32),
                right: context.sx(32),
                top: context.sy(754),
                child: PrimaryButton(
                  label: 'Bắt đầu ngay',
                  height: context.sy(56),
                  trailingIcon: Icons.arrow_forward_rounded,
                  onPressed: () => context.go(RouteNames.home),
                ),
              ),
              Positioned(
                left: 0,
                right: 0,
                top: context.sy(835),
                child: GestureDetector(
                  onTap: () => context.go(RouteNames.home),
                  child: Text(
                    'Đăng nhập',
                    textAlign: TextAlign.center,
                    style: AppTypography.labelLG.copyWith(
                      color: AppColors.textSecondaryDark,
                      fontSize: context.ss(15),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
