import 'dart:math' as math;

import 'package:flutter/material.dart';
import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_gradients.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../shared/widgets/store_purchase_notice.dart';
import 'home_artwork.dart';
import 'home_icons.dart';

class HeroCard extends StatefulWidget {
  const HeroCard({super.key, required this.onExplorePressed});

  final ValueChanged<int> onExplorePressed;

  @override
  State<HeroCard> createState() => _HeroCardState();
}

class _HeroCardState extends State<HeroCard> {
  static const _slides = [
    (
      'AI Matching\nSmart Escrow\nNFT Ownership',
      'An toàn hơn. Công bằng hơn.\nGiá trị thật cho tài sản số.',
      'Khám phá ngay',
    ),
    (
      'AI Matching',
      'Tìm công việc phù hợp\nvới kỹ năng của bạn.',
      'Xem AI Matching',
    ),
    (
      'Smart Escrow',
      'Theo dõi đơn hàng\nvà khoản tiền bảo chứng.',
      'Xem đơn hàng',
    ),
    (
      'NFT Ownership',
      'Xem tài sản số và\nPortfolio on-chain.',
      'Xem portfolio',
    ),
  ];

  /// Play build (ADR-055): same slide order, no escrow, NFT or on-chain wording.
  static const _storeSlides = [
    (
      'Freelance\nHợp đồng\nTài sản số',
      'Tìm việc, quản lý hợp đồng\nvà tài sản số của bạn.',
      'Khám phá ngay',
    ),
    (
      'AI Matching',
      'Tìm công việc phù hợp\nvới kỹ năng của bạn.',
      'Xem AI Matching',
    ),
    ('Đơn hàng', 'Theo dõi đơn hàng\nvà tiến độ bàn giao.', 'Xem đơn hàng'),
    (
      'Hồ sơ năng lực',
      'Xem tài sản số\nvà portfolio của bạn.',
      'Xem portfolio',
    ),
  ];

  int _active = 0;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) =>
        _buildHero(context, constraints.maxWidth),
  );

  Widget _buildHero(BuildContext context, double width) {
    final store = storeBuildOf(context);
    final slides = store ? _storeSlides : _slides;
    const badge = 'Marketplace tài sản số & Freelance';
    final badgeStyle = AppTypography.bodySM.copyWith(
      color: AppColors.textOnDark,
      height: 1.15,
    );
    final titleStyle = AppTypography.headingLG.copyWith(
      color: Colors.white,
      height: 1.15,
    );
    final bodyStyle = AppTypography.bodySM.copyWith(
      color: AppColors.textOnDarkSub,
      height: 1.25,
    );
    final textScaler = MediaQuery.textScalerOf(context);
    final compact = width < 340 || textScaler.scale(1) > 1.25;
    final textWidth = compact ? width - 40 : width * 0.6;
    double measure(String text, TextStyle style, double maxWidth) {
      final painter = TextPainter(
        text: TextSpan(text: text, style: style),
        textDirection: Directionality.of(context),
        textScaler: textScaler,
      )..layout(maxWidth: maxWidth);
      final height = painter.height;
      painter.dispose();
      return height;
    }

    final (headline, description, _) = slides.first;
    final height = math.max(
      190.0,
      110 +
          measure(badge, badgeStyle, width - 65) +
          6 +
          AppSpacing.sm +
          measure(headline, titleStyle, textWidth) +
          measure(description, bodyStyle, textWidth),
    );
    return ClipRRect(
      borderRadius: AppRadius.cardMD,
      child: DecoratedBox(
        decoration: const BoxDecoration(gradient: AppGradients.homeHero),
        child: SizedBox(
          height: height,
          child: Stack(
            fit: StackFit.expand,
            children: [
              // The artwork shows an NFT badge, so the Play build leaves it out.
              if (!store)
                Positioned(
                  top: 0,
                  right: 0,
                  height: height * 0.94,
                  // The artwork is near square: cap its width on wide screens
                  // so BoxFit.fill does not stretch it.
                  width: math.min(width * 0.47, height * 0.94 * 1.1),
                  child: ShaderMask(
                    blendMode: BlendMode.dstIn,
                    shaderCallback: (bounds) => const LinearGradient(
                      colors: [Colors.transparent, Colors.white, Colors.white],
                      stops: [0, 0.19, 1],
                    ).createShader(bounds),
                    child: Opacity(
                      opacity: compact ? 0.2 : 1,
                      child: const HomeArtwork('hero', fit: BoxFit.fill),
                    ),
                  ),
                ),
              PageView.builder(
                itemCount: slides.length,
                onPageChanged: (page) => setState(() => _active = page),
                itemBuilder: (context, index) {
                  final (title, body, action) = slides[index];
                  return Padding(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        DecoratedBox(
                          decoration: BoxDecoration(
                            color: AppColors.surface.withValues(alpha: 0.2),
                            borderRadius: AppRadius.chip,
                          ),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: AppSpacing.sm,
                              vertical: 3,
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(
                                  HomeIcons.circleCheck,
                                  color: AppColors.textOnDark,
                                  size: 13,
                                ),
                                const SizedBox(width: AppSpacing.xs),
                                Flexible(child: Text(badge, style: badgeStyle)),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        SizedBox(
                          width: textWidth,
                          child: Text(title, style: titleStyle),
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        SizedBox(
                          width: textWidth,
                          child: Text(body, style: bodyStyle),
                        ),
                        const Spacer(),
                        Tooltip(
                          message: action,
                          excludeFromSemantics: true,
                          child: FilledButton(
                            onPressed: () => widget.onExplorePressed(index),
                            style: FilledButton.styleFrom(
                              backgroundColor: Colors.white,
                              foregroundColor: AppColors.textPrimary,
                              minimumSize: const Size(44, 44),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                              ),
                              textStyle: AppTypography.labelLG,
                            ),
                            child: Text(action),
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
              Positioned(
                bottom: 8,
                left: 0,
                right: 0,
                child: IgnorePointer(
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      for (var i = 0; i < slides.length; i++)
                        Container(
                          margin: const EdgeInsets.symmetric(horizontal: 2.5),
                          width: 6,
                          height: 6,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: Colors.white.withValues(
                              alpha: _active == i ? 1 : 0.34,
                            ),
                          ),
                        ),
                    ],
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
